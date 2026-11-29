"""Collect the five-case LTX distilled baseline through Studio's own planner.

Reports bind requested settings, input snapshots, observed task identity and
verified output bytes. They are API/integrity evidence, not decoded-media,
perceptual, audio, lifecycle or peak-memory qualification. The operator selects
an already mounted card; this tool never changes placements or installs engines.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import math
import re
import tempfile
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Final, Literal, Protocol, cast

from pydantic import JsonValue

from foxlight_video_studio.contracts import Reference, RenderPlan, RenderRequest
from foxlight_video_studio.planning import plan_render
from foxlight_video_studio.skulk_api import (
    ApiError,
    FleetNode,
    Job,
    PlacedModel,
    SubmissionRejected,
    VideoExecution,
    VideoModel,
)

PROFILE: Final = "ltx-distilled-baseline-v1"
PROMPT: Final = (
    "A single red ball rests on a blue tabletop. The ball rolls slowly from "
    "left to right. A fixed camera watches the entire movement. Soft daylight, "
    "a plain background, and a quiet room."
)
ROOT: Final = Path(__file__).resolve().parents[1]
MAX_IMAGE_BYTES: Final = 16 * 1024 * 1024
TERMINAL: Final = frozenset({"completed", "failed", "cancelled"})


class QualificationApi(Protocol):
    """Inject the existing Studio client's bounded HTTP and media effects."""

    async def catalog_and_fleet(
        self,
    ) -> tuple[list[VideoModel], list[FleetNode], list[PlacedModel]]:
        """Read the model contracts and mounted capacity."""
        ...

    async def create_video(
        self,
        fields: dict[str, JsonValue],
        files: list[tuple[str, tuple[str, bytes]]],
    ) -> Job:
        """Create one job without retrying an ambiguous submission."""
        ...

    async def video(self, job_id: str) -> Job:
        """Read one known job's current status."""
        ...

    async def video_execution(self, job_id: str) -> VideoExecution | None:
        """Resolve the actual task to its single-host card/engine identity."""
        ...

    async def cancel_video(self, job_id: str) -> None:
        """Request cancellation of a known unfinished job."""
        ...

    async def download(
        self,
        job_id: str,
        variant: str,
        target: Path,
        expected_sha256: str | None = None,
    ) -> tuple[str, int]:
        """Keep only bytes verified against the host's output digest."""
        ...


@dataclass(frozen=True)
class Snapshot:
    """One bounded immutable image snapshot, shared by every case using it."""

    name: str
    content: bytes
    sha256: str

    def __post_init__(self) -> None:
        """Keep snapshots bounded and cryptographically bound even for API callers."""
        if (
            Path(self.name).name != self.name
            or Path(self.name).suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}
            or not 0 < len(self.content) <= MAX_IMAGE_BYTES
            or hashlib.sha256(self.content).hexdigest() != self.sha256
        ):
            raise ValueError("invalid bounded image snapshot or content digest")


@dataclass(frozen=True)
class Case:
    """A fixed LTX request and its ordered image slots; no H3 defaults apply."""

    name: str
    references: tuple[
        tuple[
            Literal["first_frame", "last_frame", "keyframe"],
            Literal[0, 1],
            float | None,
        ],
        ...,
    ] = ()

    def request(
        self, model: str, snapshots: tuple[Snapshot, Snapshot]
    ) -> RenderRequest:
        """Create the same typed request Studio plans, using actual input digests."""
        return RenderRequest(
            model=model,
            prompt=PROMPT,
            seconds=2,
            size="512x512",
            seed=7,
            audio=True,
            pipeline="distilled_two_stage",
            decoder="convolutional",
            references=tuple(
                Reference(
                    role=role, asset_sha256=snapshots[index].sha256, at_seconds=at
                )
                for role, index, at in self.references
            ),
        )


CASES: Final = (
    Case("text"),
    Case("repeat"),
    Case("first-frame", (("first_frame", 0, None),)),
    Case("first-last-frame", (("first_frame", 0, None), ("last_frame", 1, None))),
    Case("timed-keyframe", (("first_frame", 0, None), ("keyframe", 1, 1.0))),
)


def snapshot(path: Path) -> Snapshot:
    """Read one image once, rejecting oversized inputs before allocating them."""
    if path.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise ValueError("baseline references must be PNG, JPEG or WebP images")
    with path.open("rb") as handle:
        content = handle.read(MAX_IMAGE_BYTES + 1)
    if not content or len(content) > MAX_IMAGE_BYTES:
        raise ValueError("each baseline image must contain 1 byte through 16 MiB")
    return Snapshot(path.name, content, hashlib.sha256(content).hexdigest())


def fields(request: RenderRequest, plan: RenderPlan) -> dict[str, JsonValue]:
    """Encode the resolved baseline fields using Studio's multipart wire contract."""
    result: dict[str, JsonValue] = {
        "model": plan.model,
        "prompt": request.prompt,
        "mode": plan.mode,
        "seconds": plan.seconds,
        "size": f"{plan.width}x{plan.height}",
        "steps": plan.steps,
        "seed": plan.seed,
        "audio": plan.audio,
        "pipeline": plan.pipeline,
        "decoder": plan.decoder,
        "duration": "fixed",
    }
    times: list[JsonValue] = [
        reference.at_seconds
        for reference in request.references
        if reference.role == "keyframe"
    ]
    if times:
        result["keyframe_at"] = times
    return result


def _write(path: Path, record: dict[str, JsonValue]) -> None:
    """Replace an owner-only receipt atomically inside a new private session."""
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as handle:
        temporary = Path(handle.name)
        try:
            json.dump(record, handle, indent=2, sort_keys=True)
            handle.write("\n")
            handle.flush()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def _mismatches(
    job: Job,
    plan: RenderPlan,
    execution: VideoExecution | None,
    identity: str,
    inputs: list[dict[str, JsonValue]],
) -> list[str]:
    """Compare actual resolved facts, never treating requested values as observed."""
    output, stats = job.output, job.stats
    engine = None if stats is None else stats.engine
    if output is None or stats is None or engine is None or execution is None:
        return ["missing output, engine statistics or bound single-host task evidence"]
    wanted: list[tuple[str, object, object]] = [
        ("model", plan.model, job.model),
        ("task model", plan.model, execution.model),
        ("task mode", plan.mode, execution.parameters.get("mode")),
        ("task seed", plan.seed, execution.parameters.get("seed")),
        ("task duration", plan.seconds, execution.parameters.get("seconds")),
        ("task audio", plan.audio, execution.parameters.get("audio")),
        ("execution identity", identity, execution.identity),
        ("task pipeline", plan.pipeline, execution.parameters.get("pipeline")),
        ("task decoder", plan.decoder, execution.parameters.get("decoder")),
        ("pipeline", plan.pipeline, engine.pipeline),
        ("decoder", plan.decoder, engine.decoder),
        ("seed", plan.seed, engine.seed),
        ("width", plan.width, engine.width),
        ("height", plan.height, engine.height),
        ("frame count", plan.frames, engine.frame_count),
        ("sampling steps", 11, engine.steps),
        ("statistics steps", 11, stats.steps),
        ("output width", plan.width, output.width),
        ("output height", plan.height, output.height),
        ("output frames", plan.frames, output.frame_count),
        ("output rate", 24, output.fps),
        ("audio rate", 48000, output.audio_sample_rate),
        ("audio channels", 2, output.audio_channels),
    ]
    differences = [
        f"{name}: observed {ran!r}, expected {asked!r}"
        for name, asked, ran in wanted
        if asked != ran
    ]
    references = execution.parameters.get("references")
    if not isinstance(references, list) or len(references) != len(inputs):
        differences.append(
            "the task's reference inventory differs from submitted inputs"
        )
    else:
        for slot, (reference, supplied) in enumerate(
            zip(references, inputs, strict=True)
        ):
            if not isinstance(reference, dict):
                differences.append(f"task reference {slot} has no metadata")
                continue
            facts = {
                "slot": reference.get("slot"),
                "kind": reference.get("kind"),
                "role": reference.get("role"),
                "sha256": reference.get("sha256"),
                "bytes": reference.get("size_bytes", reference.get("sizeBytes")),
                "at_seconds": reference.get("at_seconds", reference.get("atSeconds")),
            }
            expected = {**supplied, "slot": slot, "kind": "image"}
            if facts != expected:
                differences.append(
                    f"task reference {slot} differs in role, digest, size or time"
                )
    return differences


async def _render(
    api: QualificationApi,
    case: Case,
    request: RenderRequest,
    plan: RenderPlan,
    snapshots: tuple[Snapshot, Snapshot],
    destination: Path,
    identity: str,
    *,
    deadline_seconds: float,
    clock: Callable[[], float],
    sleep: Callable[[float], Awaitable[None]],
) -> None:
    """Retain one submission and cancel known unfinished work on every exit."""
    payload = fields(request, plan)
    parts = [
        (
            "input_reference" if role == "first_frame" else role,
            (snapshots[index].name, snapshots[index].content),
        )
        for role, index, _at in case.references
    ]
    inputs: list[dict[str, JsonValue]] = [
        {
            "role": role,
            "sha256": snapshots[index].sha256,
            "bytes": len(snapshots[index].content),
            "at_seconds": at,
        }
        for role, index, at in case.references
    ]
    record: dict[str, JsonValue] = {
        "profile": PROFILE,
        "case": case.name,
        "request": payload,
        "plan": cast("dict[str, JsonValue]", plan.model_dump(mode="json")),
        "inputs": cast("list[JsonValue]", inputs),
        "status": "submitting",
        "api_integrity_pass": False,
    }
    receipt = destination / f"{case.name}.json"
    _write(receipt, record)
    job: Job | None = None
    execution: VideoExecution | None = None
    started = clock()
    try:
        try:
            job = await api.create_video(payload, parts)
        except SubmissionRejected:
            record["status"] = "submission_refused"
            raise
        except ApiError:
            record["status"] = "submission_unknown"
            raise
        record["job_id"] = job.id
        record["status"] = "observing"
        _write(receipt, record)
        while True:
            observed = await api.video_execution(job.id)
            if observed is not None:
                if execution is not None and observed != execution:
                    raise ValueError("the job's bound task changed during observation")
                execution = observed
            if job.status in TERMINAL:
                break
            if clock() - started >= deadline_seconds:
                raise TimeoutError(
                    f"{case.name} exceeded its {deadline_seconds:g} second deadline"
                )
            await sleep(2.0)
            job = await api.video(job.id)
        if job.status != "completed" or job.output is None:
            raise ValueError(f"{case.name} ended {job.status}: {job.error}")
        digest, size = await api.download(
            job.id, "video", destination / f"{case.name}.mp4", job.output.sha256
        )
        mismatches = _mismatches(job, plan, execution, identity, inputs)
        if digest != job.output.sha256 or size != job.output.size_bytes:
            mismatches.append("downloaded output differs from the job's declared bytes")
        record["mismatches"] = cast("list[JsonValue]", mismatches)
        record["output_sha256"] = digest
        record["output_bytes"] = size
        record["cache_reuse"] = (
            job.stats is not None and job.stats.seconds_per_step == 0
        )
        record["api_integrity_pass"] = not mismatches
        record["status"] = "completed" if not mismatches else "mismatch"
        if mismatches:
            raise ValueError(f"{case.name}: " + "; ".join(mismatches))
    except (ApiError, OSError, ValueError, TimeoutError) as error:
        record["error"] = str(error)
        raise
    finally:
        if job is None and record["status"] == "submitting":
            record["status"] = "submission_unknown"
        elif record["status"] == "observing":
            record["status"] = "incomplete"
        if job is not None:
            if job.status not in TERMINAL:
                try:
                    await asyncio.wait_for(api.cancel_video(job.id), timeout=15.0)
                    record["cancellation_requested"] = True
                except (ApiError, TimeoutError) as error:
                    record["cancellation_error"] = str(error)
            record["job"] = cast("dict[str, JsonValue]", job.model_dump(mode="json"))
        record["execution"] = (
            None
            if execution is None
            else cast("dict[str, JsonValue]", execution.model_dump(mode="json"))
        )
        record["wall_seconds"] = clock() - started
        _write(receipt, record)


async def run_profile(
    api: QualificationApi,
    model: str,
    clips: Path,
    session: str,
    snapshots: tuple[Snapshot, Snapshot],
    *,
    deadline_seconds: float = 7200.0,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> Path:
    """Plan and collect all five cases on already ready, exact installed capacity.

    The new session stays outside the checkout and preserves partial evidence on
    failure. A retry needs a new session name; ambiguous creates are never retried.
    Returned reports make no decoded-media or perceptual qualification claim.
    """
    destination = (clips.expanduser() / session).resolve()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,95}", session):
        raise ValueError("session must be a bounded name without path separators")
    if ROOT == destination or ROOT in destination.parents:
        raise ValueError("qualification evidence must stay outside the checkout")
    if not math.isfinite(deadline_seconds) or deadline_seconds <= 0:
        raise ValueError("timeout must be finite and positive")
    models, nodes, placed = await api.catalog_and_fleet()
    selected = next((item for item in models if item.id == model), None)
    if (
        selected is None
        or selected.family != "ltx-2.5"
        or selected.video.transformer_variant != "distilled"
    ):
        raise ValueError("the baseline requires an explicit LTX-2.5 distilled card")
    if (
        selected.video.fps,
        selected.video.frame_grid_multiple,
        selected.video.frame_grid_offset,
        selected.video.sampling_stage_steps,
    ) != (24, 8, 1, [8, 3]):
        raise ValueError(
            "the versioned baseline requires the 24 fps, 8+3 distilled contract"
        )
    ready = [
        item
        for item in placed
        if item.model_id == model
        and item.ready
        and item.execution_identity is not None
        and len(item.node_ids) == 1
        and item.system_role is None
    ]
    if len(ready) != 1:
        raise ValueError(
            "select one ready single-host placement with exact engine/card identity"
        )
    identity = ready[0].execution_identity
    if identity is None:
        raise ValueError("the selected placement has no exact execution identity")
    requests = [case.request(model, snapshots) for case in CASES]
    plans = [
        plan_render(request, models, nodes, placed, default_model=model)
        for request in requests
    ]
    # Installed identity alone does not prove Studio can route a render to
    # this placement. Match Start's refusal before creating evidence or work.
    if any(plan.render_host is None for plan in plans):
        raise ValueError("every baseline request must resolve a render host")
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.mkdir(mode=0o700)
    for index, image in enumerate(snapshots):
        target = destination / f"input-{index}{Path(image.name).suffix.lower()}"
        with target.open("xb") as handle:
            handle.write(image.content)
    report: dict[str, JsonValue] = {
        "profile": PROFILE,
        "prompt_sha256": hashlib.sha256(PROMPT.encode()).hexdigest(),
        "tool_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "model": model,
        "execution_identity": identity,
        "api_integrity_pass": False,
        "completed_cases": [],
        "not_evaluated": [
            "decoded_media",
            "perceptual_quality",
            "semantic_audio",
            "lifecycle",
            "whole_host_peak_memory",
        ],
    }
    manifest = destination / "report.json"
    _write(manifest, report)
    completed: list[JsonValue] = []
    try:
        for case, request, plan in zip(CASES, requests, plans, strict=True):
            async with asyncio.timeout(deadline_seconds):
                await _render(
                    api,
                    case,
                    request,
                    plan,
                    snapshots,
                    destination,
                    identity,
                    deadline_seconds=deadline_seconds,
                    clock=clock,
                    sleep=sleep,
                )
            completed.append(case.name)
            report["completed_cases"] = completed.copy()
            _write(manifest, report)
        report["api_integrity_pass"] = True
    finally:
        _write(manifest, report)
    return manifest


def main(args: argparse.Namespace) -> int:
    """Run the LTX subcommands registered by the existing qualification CLI."""
    if args.command == "ltx-plan":
        print(
            json.dumps(
                {
                    "profile": PROFILE,
                    "model": args.model,
                    "prompt": PROMPT,
                    "size": "512x512",
                    "seconds": 2,
                    "seed": 7,
                    "pipeline": "distilled_two_stage",
                    "decoder": "convolutional",
                    "frames": 49,
                    "sampling_stage_steps": [8, 3],
                    "cases": [
                        {
                            "name": case.name,
                            "attachments": [
                                {"role": role, "image_index": index, "at_seconds": at}
                                for role, index, at in case.references
                            ],
                        }
                        for case in CASES
                    ],
                    "scope": (
                        "API, task binding and byte integrity; "
                        "not perceptual qualification"
                    ),
                },
                indent=2,
            )
        )
        return 0
    asyncio.run(_run_command(args))
    return 0


async def _run_command(args: argparse.Namespace) -> None:
    """Snapshot both inputs before opening the real Studio API client."""
    from foxlight_video_studio.skulk_api import SkulkApi

    first = await asyncio.to_thread(snapshot, Path(args.first_frame).expanduser())
    last = await asyncio.to_thread(snapshot, Path(args.last_frame).expanduser())
    api = SkulkApi(args.api)
    try:
        report = await run_profile(
            api,
            args.model,
            Path(args.clips),
            args.session,
            (first, last),
            deadline_seconds=args.timeout,
        )
        print(report)
    finally:
        await api.close()
