"""Prompt refinement: an intent rewritten into the model's prompt structure.

MiniMax trained H3 on prompts with a fixed shape (an alignment instruction,
shot-by-shot description, soundscape, music; the full-reference form adds
subject definitions and retention analysis). The studio carries MiniMax's
own guides verbatim and has a chat model the fleet already holds follow
them, so an operator writes intent and the render receives structure.
Everything stays on the fleet: the guide, the intent, and the reply.

A rewrite takes longer than one governed call may, so it is a durable
operation like a render: ``submit`` starts the completion as an owned task,
``observe`` reports it, and ``cancel`` stops it. The task lives in the
child's memory; a restart cannot resume it, and an interrupted row is
reported as such rather than silently rerun.

For SDK authors this is the second ``JobAdapter`` example: the same
submit/observe/cancel contract can describe work that has no durable remote
job API. ``OperationService`` and ``OperationRunner`` still journal its
status, but the reference here names an in-memory task. After restart the
adapter reports the lost task as a failure; journal persistence cannot restore it
or justify an automatic rerun.

Guide selection, reference labels, context budgeting and prompt cleanup are
H3 application rules, not SDK features. References are named but their media
bytes are not sent to the chat model. The whole reply can exceed the SDK's
operation-result bound, so the capability stores a bounded complete prompt
file and explicitly reports truncation in the journal result.
"""

import asyncio
import hashlib
import json
import logging
import math
import re
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Final, final

from pydantic import JsonValue, ValidationError
from skulk_capability_sdk.operations import (
    MAX_RESULT_BYTES,
    OperationState,
    SubmissionRefused,
)
from skulk_capability_sdk.storage import atomic_private, secure_directory

from .assets import AssetLibrary
from .contracts import (
    MAX_REFINED_CHARS,
    STEERING_ROLES,
    AssetKind,
    ReferenceLabel,
    RefineRequest,
    RefineResult,
    VideoMode,
)
from .guides import GuideName, guide_sha256, guide_text
from .planning import derive_mode
from .skulk_api import (
    ApiError,
    ChatFailed,
    ChatModel,
    PlacedModel,
    SkulkApi,
    SubmissionRejected,
    UnusableReply,
)

_log: Final = logging.getLogger(__name__)

MAX_OUTPUT_TOKENS: Final = 2048
"""Room for the longest full-reference rewrite the guide describes."""

MIN_OUTPUT_TOKENS: Final = 1024
"""The least room a rewrite is given; below it the guide's sections cannot fit."""

ESTIMATED_CHARS_PER_TOKEN: Final = 4.0
"""What the guides measure on the fleet's tokenizers; the check is a budget,
not an admission, so a whole-token estimate is enough."""
TEMPERATURE: Final = 0.4
"""Low enough to keep the structure, high enough to write."""
KEEP_REFINEMENTS: Final = 256
"""Prompt files kept beside the journal; as many as it retains rows."""
RESULT_BUDGET_BYTES: Final = MAX_RESULT_BYTES - 256
"""What a result may encode to and still be recorded; the journal measures
the canonical JSON in bytes, so the prompt is cut to fit and kept whole in
its file."""

BASE_SECTIONS: Final = (
    "integrated_multimodal_description:",
    "overall_soundscape:",
    "non_diegetic_music:",
)
REFERENCE_SECTIONS: Final = (
    "subject_definitions:",
    "summary:",
    "retention_analysis:",
    "detailed_description:",
    "overall_soundscape:",
    "non_diegetic_music:",
)

_THINK: Final = re.compile(r"<think>.*?</think>\s*", re.DOTALL)
_FENCE: Final = re.compile(r"^```[a-zA-Z]*\n(.*?)\n```\s*$", re.DOTALL)

Observation = tuple[
    OperationState, float | None, str | None, dict[str, JsonValue] | None, str | None
]


class RefineRefused(SubmissionRefused):
    """The request cannot be refined as asked; the message is operator-safe."""


class ReplyUnusable(ValueError):
    """The chat model's reply is not a prompt; the message is operator-safe."""


def guide_for(mode: VideoMode) -> GuideName:
    """Which guide a mode follows: full reference for ref2va, base otherwise."""
    return "reference" if mode == "ref2va" else "base"


def assign_labels(
    request: RefineRequest, kinds: dict[str, AssetKind]
) -> list[ReferenceLabel]:
    """Name every attached asset the way the guides do.

    Keyframes are pictures, first then last; reference images continue the
    picture numbering; reference videos and audio are numbered on their own.
    A keyframe that is not an image cannot anchor a frame and is refused, as
    is an asset the library does not hold.
    """
    labels: list[ReferenceLabel] = []
    pictures = videos = audios = 0
    if request.seconds is None and any(
        r.role == "keyframe" for r in request.references
    ):
        # A timed anchor only means something against a fixed length; the
        # guide would otherwise be asked for a clip under 15 seconds with
        # anchors that may lie beyond it.
        raise RefineRefused("set the clip length to refine with timed keyframes")
    # The ControlNet's inputs steer structure or mark a region to
    # regenerate; the prompt describes content, so none of them is named.
    ordered = sorted(
        (r for r in request.references if r.role not in STEERING_ROLES),
        key=lambda r: (
            {"first_frame": 0, "keyframe": 1, "last_frame": 2, "reference": 3}[r.role],
            r.at_seconds or 0.0,
        ),
    )
    for reference in ordered:
        kind = kinds.get(reference.asset_sha256)
        if kind is None:
            raise RefineRefused("a referenced asset is not in the library")
        if reference.role != "reference" and kind != "image":
            raise RefineRefused("a keyframe must be an image")
        if kind == "image":
            pictures += 1
            label = f"Picture {pictures}"
        elif kind == "video":
            videos += 1
            label = f"Video {videos}"
        else:
            audios += 1
            label = f"Audio {audios}"
        labels.append(
            ReferenceLabel(
                asset_sha256=reference.asset_sha256,
                role=reference.role,
                kind=kind,
                label=label,
                at_seconds=reference.at_seconds,
            )
        )
    return labels


def build_messages(
    request: RefineRequest,
    mode: VideoMode,
    guide: GuideName,
    labels: list[ReferenceLabel],
) -> list[dict[str, str]]:
    """The system instruction (the guide) and the user turn (the intent)."""
    system = (
        "You rewrite a user's intent into a MiniMax H3 video prompt. Follow the "
        "guide below exactly: its structure, field names, labels, and phrasing "
        "rules. Reply with the final prompt only: no preface, no commentary, no "
        "code fences, no markdown headings.\n\n" + guide_text(guide)
    )
    if guide == "reference":
        system += (
            "\n\nThe shared basics (shots, camera motion, speakers, dialogue, "
            "on-screen text, soundscape, music) follow the base guide:\n\n"
            + guide_text("base")
        )
    facts: list[str] = []
    facts.append(f"Task type: {mode.upper()}.")
    if request.seconds is not None:
        facts.append(f"Target video duration: {request.seconds:.2f} seconds.")
    else:
        facts.append("Target video duration: not fixed; keep it under 15 seconds.")
    if labels:
        facts.append("Attached reference assets, by label:")
        for label in labels:
            role = {
                "first_frame": "the first frame of the target video (0.00 seconds)",
                "keyframe": (
                    "the frame of the target video at "
                    f"{label.at_seconds or 0:.2f} seconds"
                ),
                "last_frame": "the last frame of the target video",
                "reference": f"a reference {label.kind}",
            }[label.role]
            facts.append(f"- <{label.label}>: {role}.")
    else:
        facts.append("No reference assets are attached.")
    if mode == "fl2va" and labels:
        first = any(label.role == "first_frame" for label in labels)
        last = any(label.role == "last_frame" for label in labels)
        timed = [label for label in labels if label.role == "keyframe"]
        if timed:
            marks = [
                f"{label.label} at {label.at_seconds or 0:.2f} seconds"
                for label in timed
            ]
            if first:
                marks.insert(0, "Picture 1 at 0.00 seconds")
            ending = next(
                (label for label in labels if label.role == "last_frame"), None
            )
            if ending is not None:
                when = (
                    f"{request.seconds:.2f} seconds"
                    if request.seconds is not None
                    else "the duration mark"
                )
                marks.append(f"{ending.label} at the end ({when})")
            facts.append(
                "Use the multi-keyframe alignment instruction naming every picture "
                f"with its time ({', '.join(marks)})."
            )
        elif first and last:
            facts.append(
                "Use the FL2VA alignment instruction with Picture 1 at 0.00 seconds "
                "and Picture 2 at the duration mark."
            )
        elif first:
            facts.append("Use the I2VA first-frame instruction.")
        elif last:
            facts.append("Use the L2VA last-frame instruction.")
    # Small chat models tend to start straight at the shot; the guides'
    # first line is load-bearing for the model that consumes the prompt: the
    # alignment instruction for keyframe modes, the first field otherwise.
    keyframes = {label.role for label in labels if label.role != "reference"}
    if guide == "reference":
        opening = "subject_definitions:"
    elif keyframes == {"first_frame"}:
        opening = "For the target video, at 0.00 seconds into the target video"
    elif keyframes:
        opening = "How the reference pictures align with the target video"
    else:
        opening = "integrated_multimodal_description:"
    facts.append(
        f"Begin the reply with the line starting `{opening}` and keep every "
        "field name the guide names, in the guide's order."
    )
    user = "\n".join(facts) + "\n\nUser intent:\n" + request.prompt.strip()
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


def parse_reply(text: str, guide: GuideName) -> tuple[str, list[str]]:
    """The prompt inside a reply, with warnings for a shape the guide did not ask."""
    cleaned = _THINK.sub("", text).strip()
    fenced = _FENCE.match(cleaned)
    if fenced is not None:
        cleaned = fenced.group(1).strip()
    if not cleaned:
        raise ReplyUnusable("the chat model returned no prompt")
    warnings: list[str] = []
    if len(cleaned) > MAX_REFINED_CHARS:
        cleaned = cleaned[:MAX_REFINED_CHARS]
        warnings.append("the rewrite was longer than the bound and was cut")
    sections = BASE_SECTIONS if guide == "base" else REFERENCE_SECTIONS
    missing = [name for name in sections if name not in cleaned]
    if missing:
        warnings.append(
            "the rewrite lacks the guide's sections: " + ", ".join(missing)[:200]
        )
    return cleaned, warnings


def estimate_tokens(text: str) -> int:
    """About how many tokens the text is, rounded up."""
    return math.ceil(len(text) / ESTIMATED_CHARS_PER_TOKEN)


def context_of(model: str, placed: list[PlacedModel]) -> int | None:
    """The smallest context window among the model's ready placements.

    None when the fleet states no window: the check cannot run, and the
    engine's own refusal (carried through :class:`ChatFailed`) is the account.
    """
    windows = [
        p.context_tokens
        for p in placed
        if p.model_id == model and p.ready and p.context_tokens is not None
    ]
    return min(windows) if windows else None


def output_budget(
    messages: list[dict[str, str]],
    model: str,
    guide: GuideName,
    context_tokens: int | None,
) -> int:
    """How many tokens the rewrite may have, or a refusal that says why not.

    The reference guide alone runs near ten thousand tokens with the base
    guide it carries, more than a small placement's whole window; sending it
    anyway costs a round trip and comes back as an engine error with none of
    the numbers. So the budget is settled here: the room left after the
    messages, capped at the full allowance, and never less than a rewrite
    needs.
    """
    if context_tokens is None:
        return MAX_OUTPUT_TOKENS
    needed = sum(estimate_tokens(message["content"]) for message in messages)
    room = context_tokens - needed
    if room < MIN_OUTPUT_TOKENS:
        # The journal's error field is bounded; a card id can be long.
        reason = (
            f"the {guide} guide and the intent need about {needed} tokens and a "
            f"rewrite {MIN_OUTPUT_TOKENS} more; {model[:96]} holds {context_tokens}; "
            f"use a chat model placed with at least "
            f"{needed + MIN_OUTPUT_TOKENS} tokens of context"
        )
        _log.info("refine refused: %s", reason)
        raise RefineRefused(reason)
    return min(MAX_OUTPUT_TOKENS, room)


def choose_chat_model(
    wanted: str | None, models: list[ChatModel], placed: list[PlacedModel]
) -> str:
    """The chat card to rewrite with.

    The requested (or configured) card must be in the catalog and held ready
    somewhere; otherwise the first text card a placement holds ready, with
    the fabric's own placements (the steward) taken last.
    """
    cataloged = {model.id for model in models}
    ready = {p.model_id: p for p in placed if p.ready}
    if wanted is not None:
        if wanted not in cataloged:
            raise RefineRefused("the chat model is not in the catalog")
        if wanted not in ready:
            raise RefineRefused("the chat model is not placed and ready")
        return wanted
    candidates = [
        model.id
        for model in models
        if model.id in ready and ready[model.id].system_role is None
    ] + [
        model.id
        for model in models
        if model.id in ready and ready[model.id].system_role is not None
    ]
    if not candidates:
        raise RefineRefused("no text-generation model is placed and ready")
    return candidates[0]


def plan_digest(
    request: RefineRequest, model: str, guide: GuideName, labels: list[ReferenceLabel]
) -> str:
    """One digest over everything the rewrite will be given."""
    reviewed: dict[str, JsonValue] = {
        "request": json.loads(
            request.model_copy(update={"plan_digest": None}).model_dump_json()
        ),
        "model": model,
        "guide": guide,
        "guide_sha256": guide_sha256(guide),
        "labels": [json.loads(label.model_dump_json()) for label in labels],
    }
    return hashlib.sha256(
        json.dumps(reviewed, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


@dataclass
class Prepared:
    """Everything a rewrite needs, resolved before anything is sent."""

    request: RefineRequest
    mode: VideoMode
    guide: GuideName
    model: str
    labels: list[ReferenceLabel]
    messages: list[dict[str, str]]
    max_tokens: int


@dataclass
class _Job:
    task: asyncio.Task[RefineResult]
    prepared: Prepared


@final
class ChatRefineAdapter:
    """Submit, observe and cancel one rewrite as an owned task."""

    def __init__(
        self,
        api: SkulkApi,
        assets: AssetLibrary,
        refinements: Path,
        *,
        refine_model: str | None,
        timeout_seconds: float,
    ) -> None:
        secure_directory(refinements)
        self.api = api
        self.assets = assets
        self.refinements = refinements
        self.refine_model = refine_model
        self.timeout_seconds = timeout_seconds
        self._jobs: dict[str, _Job] = {}

    async def prepare(self, payload: dict[str, JsonValue]) -> Prepared:
        """Resolve the request: mode, guide, labels, model, and the messages."""
        try:
            request = RefineRequest.model_validate_json(json.dumps(payload))
        except ValidationError as error:
            raise RefineRefused("the refine request is not valid") from error
        mode = derive_mode(request)
        guide = guide_for(mode)
        digests = [reference.asset_sha256 for reference in request.references]
        kinds = (
            await asyncio.to_thread(self.assets.kinds_of, digests) if digests else {}
        )
        labels = assign_labels(request, kinds)
        try:
            models, _nodes, placed = await self.api.chat_models_and_fleet()
        except UnusableReply as error:
            raise RefineRefused("the fleet's placements could not be read") from error
        except (ApiError, OSError) as error:
            # Nothing has been sent yet: a lookup that fails is a definite
            # refusal the caller can retry, never an uncertain submission.
            raise RefineRefused("the Skulk API did not answer") from error
        model = choose_chat_model(request.model or self.refine_model, models, placed)
        if request.plan_digest is not None and request.plan_digest != plan_digest(
            request, model, guide, labels
        ):
            # The fleet moved between review and start: a different model,
            # guide, or labelling than the one approved is not rewritten.
            raise RefineRefused("the plan changed since it was reviewed")
        messages = build_messages(request, mode, guide, labels)
        max_tokens = output_budget(messages, model, guide, context_of(model, placed))
        return Prepared(
            request=request,
            mode=mode,
            guide=guide,
            model=model,
            labels=labels,
            messages=messages,
            max_tokens=max_tokens,
        )

    async def submit(self, operation_id: str, payload: dict[str, JsonValue]) -> str:
        """Start the rewrite; the operation id is the reference."""
        prepared = await self.prepare(payload)
        self._jobs[operation_id] = _Job(
            task=asyncio.create_task(self._run(operation_id, prepared)),
            prepared=prepared,
        )
        return operation_id

    async def _run(self, operation_id: str, prepared: Prepared) -> RefineResult:
        started = time.monotonic()
        async with asyncio.timeout(self.timeout_seconds):
            reply = await self.api.chat_completion(
                prepared.model,
                prepared.messages,
                max_tokens=prepared.max_tokens,
                temperature=TEMPERATURE,
                timeout_seconds=self.timeout_seconds,
            )
        if reply.finish_reason not in (None, "stop"):
            # A reply cut by the token budget or a filter is not the prompt
            # the guide asked for, whatever sections it happens to contain.
            raise ReplyUnusable("the chat model stopped before finishing the rewrite")
        prompt, warnings = parse_reply(reply.content, prepared.guide)
        # The whole prompt lives in its own file; the journal row carries as
        # much of it as fits its bound, and says when that is less.
        path = self.refinements / f"{operation_id}.txt"
        await asyncio.to_thread(self._keep, path, prompt)
        result = RefineResult(
            prompt=prompt,
            prompt_path=str(path),
            guide=prepared.guide,
            guide_sha256=guide_sha256(prepared.guide),
            model=prepared.model,
            mode=prepared.mode,
            labels=tuple(prepared.labels),
            input_tokens=reply.input_tokens,
            output_tokens=reply.output_tokens,
            elapsed_seconds=round(time.monotonic() - started, 3),
            warnings=tuple(warnings[:8]),
        )
        return fit_result(result)

    def _keep(self, path: Path, prompt: str) -> None:
        atomic_private(path, prompt.encode())
        entries = sorted(
            (
                entry
                for entry in self.refinements.iterdir()
                if entry.suffix == ".txt" and entry.is_file()
            ),
            key=lambda entry: entry.stat().st_mtime,
        )
        for stale in entries[: max(0, len(entries) - KEEP_REFINEMENTS)]:
            stale.unlink(missing_ok=True)

    async def observe(self, reference: str) -> Observation:
        """Mirror the task; a reference this process never started is over."""
        job = self._jobs.get(reference)
        if job is None:
            # The task lived in a process that is gone: nothing can be
            # resumed, and nothing was sent that a rerun would duplicate.
            return (
                "failed",
                None,
                None,
                None,
                "the refinement did not survive a restart; start it again",
            )
        if not job.task.done():
            return "running", None, "refining", None, None
        del self._jobs[reference]
        if job.task.cancelled():
            return "cancelled", None, None, None, None
        error = job.task.exception()
        if error is None:
            result = job.task.result()
            return (
                "succeeded",
                1.0,
                "done",
                json.loads(result.model_dump_json()),
                None,
            )
        return "failed", None, None, None, _failure_reason(error)

    async def cancel(self, reference: str) -> None:
        """Stop the task; the observation reports it cancelled once it is."""
        job = self._jobs.get(reference)
        if job is not None:
            job.task.cancel()


def encoded_size(result: RefineResult) -> int:
    """The bytes the journal measures for this result."""
    return len(
        json.dumps(
            json.loads(result.model_dump_json()), sort_keys=True, separators=(",", ":")
        ).encode()
    )


def fit_result(result: RefineResult) -> RefineResult:
    """The result, its prompt cut until the whole encodes inside the bound."""
    if encoded_size(result) <= RESULT_BUDGET_BYTES:
        return result
    warnings = (*result.warnings[:7], "the prompt was cut to fit; the file is whole")
    prompt = result.prompt
    fitted = result.model_copy(update={"truncated": True, "warnings": warnings})
    while prompt:
        fitted = fitted.model_copy(update={"prompt": prompt})
        excess = encoded_size(fitted) - RESULT_BUDGET_BYTES
        if excess <= 0:
            return fitted
        # Each cut character frees at least one encoded byte; an escaped one
        # frees up to six, so the cut converges in a few passes.
        prompt = prompt[: max(0, len(prompt) - max(1, excess // 6))]
    raise ReplyUnusable("the rewrite cannot be recorded")


def _failure_reason(error: BaseException) -> str:
    if isinstance(error, TimeoutError):
        return "the chat model did not answer within the refine bound"
    if isinstance(error, SubmissionRejected):
        return "the chat model refused the request"
    if isinstance(error, ChatFailed):
        _log.warning("refine failed: %s", error)
        return str(error)
    if isinstance(error, UnusableReply):
        return "the chat model's reply could not be used"
    if isinstance(error, ApiError):
        return "the Skulk API did not answer"
    if isinstance(error, ReplyUnusable):
        return str(error)
    if isinstance(error, ValidationError):
        return "the rewrite did not fit the result contract"
    return "the refinement failed"
