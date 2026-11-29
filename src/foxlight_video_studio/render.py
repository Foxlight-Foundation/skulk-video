"""The render backend adapter: one durable operation is one Skulk video job.

``submit`` plans the request again at submission time (so the plan a caller
reviewed is the plan submitted, or the start fails loudly), posts the job,
and returns its id as the backend reference. ``observe`` mirrors the job and,
on completion, brings the clip home into the studio's own root so playback
outlives the API node's 24 hour content window. ``cancel`` asks the API to
stop the job; the runner keeps observing until the job says it stopped.

This is an SDK operation adapter, not a second job scheduler. The SDK
``OperationRunner`` calls ``submit``, ``observe`` and ``cancel``; this class
translates those hooks into the Skulk HTTP job API. The runner owns durable
reservation/state transitions. The adapter owns backend-specific validation,
job references, output collection and application retention.

The important boundary is the create call. Invalid/pre-send work and a
confirmed rejection can raise ``SubmissionRefused`` (``RenderRefused``).
A transport failure during submission is ambiguous and must propagate so
the runner preserves uncertainty, rather than treating a missing reply as
permission to create another job. A stored Skulk job ID is recoverable;
an accepted create whose ID was lost cannot be reconstructed by this adapter.

Only verified, locally collected media becomes a successful Studio result.
The operation result holds media facts and paths, not video bytes; playback
uses the application's HTTP surface. H3 multipart roles, collection retries
and clip pruning are Studio policy, while the three adapter hooks are the
pattern to reuse.
"""

import asyncio
import errno
import hashlib
import json
import logging
import os
import re
import stat
import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Final, cast, final

from pydantic import JsonValue, ValidationError
from skulk_capability_sdk.operations import OperationState, SubmissionRefused
from skulk_capability_sdk.storage import secure_directory

from .clips import clip_facts
from .contracts import STEERING_ROLES, RenderRequest, RenderResult, Timing
from .media import IMAGE_EXTENSIONS, KINDS, asset_dimensions, asset_kinds
from .motion_data import MAX_MOTION_BYTES, parse_motion_data
from .planning import (
    PlanError,
    complete_from_keyframe,
    host_key,
    host_nodes,
    plan_render,
    resolved_parameters,
)
from .refusals import core_refusal, job_failure
from .skulk_api import (
    JOB_ID_PATTERN,
    ApiError,
    ContentMismatch,
    ContentTooLarge,
    Job,
    JobUnknown,
    SkulkApi,
    SubmissionRejected,
    UnusableReply,
    VideoExecution,
)
from .sources import gather_media, motion_frame_count
from .speed import TimingLog, exact_timing_key, model_passes
from .workflows import WorkflowSettings

_log: Final = logging.getLogger(__name__)

Observation = tuple[
    OperationState, float | None, str | None, dict[str, JsonValue] | None, str | None
]

_STATES: dict[str, OperationState] = {
    "queued": "queued",
    "in_progress": "running",
    "completed": "succeeded",
    "failed": "failed",
    "cancelled": "cancelled",
}

COLLECT_ATTEMPTS = 3
COLLECT_WINDOW_SECONDS = 600.0
"""How long a finished clip that cannot be brought home is tried again.

Core keeps a finished job's output for a day, so a full disk or a passing
API fault need not lose the take; ten minutes gives the operator time to
act on the named cause without one stuck collection holding the queue.
"""
MAX_ASSET_BYTES = 128 * 1024 * 1024
"""Attachments per request. The video route accepts 256 MiB, but a snapshot
is read into a growing buffer and frozen into bytes, so the child briefly
holds two copies; half the route's cap keeps that peak inside it."""
PRE_SEND_SECONDS = 45.0
MAX_ASSET_ENTRIES = 4096
STALE_PART_SECONDS = 2 * 3600
"""Age past which a leftover partial download is swept; longer than any
download the studio bounds."""
"""Directory entries the asset lookup will scan; the library is bounded."""
"""Deadline for the work before the create request (catalog and fleet reads,
asset snapshots); below the runner's submit budget so its expiry is the
adapter's own refusal rather than the runner's cancellation."""
"""Observations that may fail to fetch a finished clip before the render is
recorded as failed; a transient API hiccup gets a second and third try."""

_FORM_ROLES = {
    "first_frame": "input_reference",
    "last_frame": "last_frame",
    "keyframe": "keyframe",
    "reference": "reference",
    "control": "control",
    "mask": "mask",
    "source": "source_video",
    "motion_tracks": "motion_track_data",
}


class RenderPathRefused(ApiError):
    """A clip's place in the renders directory cannot be written; retrying
    cannot change that, so its collection fails without the retry window."""


class RenderRefused(SubmissionRefused):
    """Known refusal with no accepted job to reconcile; safe to show an operator.

    This includes pre-send failure and a definite backend rejection. Transport
    uncertainty during create is deliberately not converted to this exception.
    """


@final
class SkulkRenderAdapter:
    """Submit, observe, and cancel renders through the host video job API."""

    def __init__(
        self,
        api: SkulkApi,
        *,
        assets: Path,
        renders: Path,
        default_model: str | None,
        keep_renders: int = 32,
        kept: Callable[[], frozenset[str]] = frozenset,
        pruned: Callable[[str], None] | None = None,
        timings: TimingLog | None = None,
    ) -> None:
        self.keep_renders = keep_renders
        self.pruned = pruned
        """Told each render job whose clip the pruner removed; its take says so."""
        self.timings = timings
        """Where each collected render's timing is remembered, to learn host speed."""
        self.kept = kept
        """The takes an operator asked to keep; pruning passes over them."""
        self.pre_send_seconds = PRE_SEND_SECONDS
        self._collect_attempts: dict[str, int] = {}
        self._collect_since: dict[str, float] = {}
        self.collect_window_seconds = COLLECT_WINDOW_SECONDS
        """How long a finished clip that cannot be collected is retried."""
        self._cleanups: dict[str, asyncio.Future[None]] = {}
        self._executions: dict[str, VideoExecution | None] = {}
        self.api = api
        self.assets = assets
        self.renders = renders
        self.default_model = default_model
        # Owner-only real directories: a symlink here would let a render
        # land, or pruning delete, outside the studio root.
        secure_directory(self.assets)
        secure_directory(self.renders)

    async def _before_send[T](self, pending: Awaitable[T]) -> T:
        """Await pre-send work under the adapter's own deadline.

        Up to the create request nothing has left the child, so a deadline
        here is a definite refusal, never an uncertain submission. The
        deadline is the adapter's, shorter than the runner's submit budget,
        so its expiry is distinguishable from the runner cancelling the
        worker at shutdown: that cancellation propagates untouched and the
        worker stops. The create request itself is not guarded; a
        cancellation during it is genuinely ambiguous.
        """
        try:
            async with asyncio.timeout(self.pre_send_seconds):
                return await pending
        except TimeoutError:
            raise RenderRefused(
                "submission timed out before anything was sent"
            ) from None

    async def _snapshot_asset(self, sha256: str, allowance: int) -> tuple[str, bytes]:
        """The asset's bytes, verified and frozen before anything is sent.

        One worker thread finds the entry (a bounded directory scan), opens
        it without following links, checks it is this user's regular file,
        reads it to EOF under the allowance while hashing, and closes it;
        the bytes it returns are the bytes uploaded, so neither a swap of the
        path nor a write in place after verification can change what is
        sent, and no handle exists outside the thread. Nothing here touches
        the event loop's thread.
        """
        try:
            name, digest, content = await asyncio.to_thread(
                read_asset, self.assets, sha256, allowance
            )
        except FileNotFoundError as error:
            raise RenderRefused(
                "a referenced asset is not in the studio's library"
            ) from error
        except OSError as error:
            raise RenderRefused("a referenced asset could not be read") from error
        except AssetTooLarge as error:
            raise RenderRefused(str(error)) from error
        if digest != sha256:
            # A name is a claim; the reviewed plan bound the bytes.
            raise RenderRefused("a referenced asset no longer matches its digest")
        return name, content

    async def _prepare(
        self, request: RenderRequest
    ) -> tuple[dict[str, JsonValue], list[tuple[str, tuple[str, bytes]]]]:
        """Everything before the create request, under one deadline.

        The live catalog and fleet, the plan (and its digest check), and the
        verified asset snapshots. Any failure here is a refusal: nothing has
        left the child.
        """
        try:
            models, nodes, placed = await self.api.catalog_and_fleet()
        except (ApiError, OSError) as error:
            # Nothing has been sent yet: a definite failure, never an
            # uncertain row that would hold the id and the worker's attention.
            raise RenderRefused(
                "the Skulk API did not answer before submission"
            ) from error
        # The same keyframe completion the reviewed plan ran, so the digest
        # binds the canvas the caller saw.
        request = await asyncio.to_thread(
            complete_from_keyframe,
            request,
            lambda sha256: asset_dimensions(self.assets, sha256),
        )
        # The same source checks the reviewed plan ran, from the same library.
        media = await asyncio.to_thread(
            gather_media,
            request,
            lambda sha256: clip_facts(self.assets / f"{sha256}.mp4"),
            lambda sha256: asset_dimensions(self.assets, sha256),
            lambda sha256: motion_frame_count(self.assets, sha256),
            lambda digests: asset_kinds(self.assets, digests),
        )
        try:
            plan = plan_render(
                request,
                models,
                nodes,
                placed,
                default_model=self.default_model,
                media=media,
                unreadable=self.api.unreadable_cards,
            )
        except PlanError as error:
            raise RenderRefused(str(error)) from error
        if plan.render_host is None:
            raise RenderRefused("the model is not placed on any node")
        if request.plan_digest is not None and request.plan_digest != plan.plan_digest:
            # The catalog, placement, or default changed since the caller
            # reviewed the plan: render nothing rather than something else.
            raise RenderRefused("the plan changed since it was reviewed")
        fields: dict[str, JsonValue] = {
            "model": plan.model,
            "prompt": request.prompt,
            "mode": plan.mode,
            "seconds": plan.seconds,
            "size": f"{plan.width}x{plan.height}",
            "steps": plan.steps,
            "audio": plan.audio,
        }
        if plan.adapter is not None:
            fields["lora"] = plan.adapter
        if plan.adapter is not None and plan.adapter_strength is not None:
            fields["lora_strength"] = plan.adapter_strength
        if plan.seed is not None:
            fields["seed"] = plan.seed
        # The engine settings go as resolved, not as requested: the render is
        # the reviewed plan even when a card's defaults change after review.
        if plan.sampler is not None:
            fields["sampler"] = plan.sampler
        if plan.scheduler is not None:
            fields["scheduler"] = plan.scheduler
        if plan.family == "ltx-2.5":
            resolved = resolved_parameters(plan, request)
            for name in WorkflowSettings.model_fields:
                if name in resolved:
                    fields[name] = resolved[name]
        if plan.video_shift is not None:
            fields["video_shift"] = plan.video_shift
        if plan.audio_shift is not None:
            fields["audio_shift"] = plan.audio_shift
        if plan.reference_fidelity is not None:
            fields["reference_fidelity"] = plan.reference_fidelity
        # The ControlNet's settings go as resolved, like every other setting;
        # the plan carries them only beside a control clip or a mask.
        if plan.control_kind is not None:
            fields["control_kind"] = plan.control_kind
        if plan.control_strength is not None:
            fields["control_strength"] = plan.control_strength
        if plan.control_start is not None:
            fields["control_start"] = plan.control_start
        if plan.control_end is not None:
            fields["control_end"] = plan.control_end
        files: list[tuple[str, tuple[str, bytes]]] = []
        total = 0
        # Timed keyframes pair with keyframe_at values in part order; the
        # route reads both lists side by side.
        times: list[JsonValue] = [
            reference.at_seconds
            for reference in request.references
            if reference.role == "keyframe" and reference.at_seconds is not None
        ]
        if times:
            fields["keyframe_at"] = times
        for reference in request.references:
            # The route's cap is per request: each asset may take only what
            # the earlier ones left, and the reader stops before allocating
            # past it, so the child's memory stays inside the bound.
            name, content = await self._snapshot_asset(
                reference.asset_sha256,
                min(MAX_ASSET_BYTES - total, MAX_MOTION_BYTES)
                if reference.role == "motion_tracks"
                else MAX_ASSET_BYTES - total,
            )
            extension = name.rsplit(".", 1)[-1]
            kind = KINDS.get(extension, ("",))[0]
            if kind == "data" or reference.role == "motion_tracks":
                if (
                    kind != "data"
                    or reference.role != "motion_tracks"
                    or request.motion_tracks is None
                ):
                    raise RenderRefused(
                        "path data can only serve the Motion Track role"
                    )
                try:
                    paths = parse_motion_data(content)
                except ValueError as error:
                    raise RenderRefused("Motion Track data is invalid") from error
                if paths.frame_count != plan.frames:
                    raise RenderRefused(
                        "Motion paths must match every planned output frame"
                    )
            if plan.family == "ltx-2.5" and (
                (
                    request.audio_conditioning is not None
                    and reference.role == "reference"
                    and kind != "audio"
                )
                or (
                    (request.editing is not None or request.inpainting is not None)
                    and reference.role == "source"
                    and kind != "video"
                )
                or (
                    request.inpainting is not None
                    and reference.role == "mask"
                    and kind not in ("image", "video")
                )
                or (
                    request.union_control is not None
                    and reference.role == "control"
                    and kind != "video"
                )
            ):
                raise RenderRefused(
                    "LTX source media must match its audio, editing or Union role"
                )
            if (
                reference.role in ("first_frame", "last_frame", "keyframe")
                and extension not in IMAGE_EXTENSIONS
            ):
                # The page offers keyframe roles on pictures only; an API
                # caller naming a clip or audio is refused here, before
                # anything is sent, rather than by the engine.
                raise RenderRefused("a keyframe must be a picture in the library")
            if (
                reference.role in STEERING_ROLES
                and KINDS.get(extension, ("",))[0] == "audio"
            ):
                # The ControlNet reads frames; a sound has none.
                raise RenderRefused(
                    {
                        "control": "a guide must be a clip or a picture",
                        "mask": "a mask must be a picture or a clip",
                    }.get(reference.role, "a source must be a clip or a picture")
                )
            files.append((_FORM_ROLES[reference.role], (name, content)))
            total += len(content)
        return fields, files

    async def submit(self, operation_id: str, payload: dict[str, JsonValue]) -> str:
        """SDK adapter hook: prepare once, post one job, return its backend ID.

        The runner already reserved ``operation_id`` and records uncertainty
        around this hook. Skulk's create route does not use that operation ID
        as an external idempotency key; a lost acknowledgement is not a reason
        to retry this POST. The returned ID is what restart observation needs.
        """
        try:
            request = RenderRequest.model_validate_json(json.dumps(payload))
        except ValidationError as error:
            raise RenderRefused("render input is not a valid request") from error
        fields, files = await self._before_send(self._prepare(request))
        try:
            job = await self.api.create_video(fields, files)
        except SubmissionRejected as error:
            # Core read the request and declined it, so its reason is the
            # person's to act on; nothing was created to reconcile.
            raise RenderRefused(core_refusal(error.status, error.detail)) from error
        return job.id

    async def observe(self, reference: str) -> Observation:
        """Mirror the job; a completed job is fetched into the studio root first."""
        try:
            job = await self.api.video(reference)
        except ApiError as error:
            # The API is the only source of truth; an unknown job cannot be
            # observed again, so it is a failure rather than a retry loop.
            if "unknown" in str(error):
                return "failed", None, None, None, "the API no longer knows the job"
            raise
        state = _STATES.get(job.status)
        if state is None:
            # A state the studio does not know is not evidence the job ended:
            # raising keeps the row observed (transient before the bound) and
            # lets the runner park it outstanding, reference kept, once the
            # bound has passed and the backend still answers this way.
            raise ApiError("the API reported a job state the studio does not know")
        progress = (
            None if job.progress is None else max(0.0, min(1.0, job.progress / 100))
        )
        if state == "failed":
            self._executions.pop(reference, None)
            code = job.error.get("code") if isinstance(job.error, dict) else None
            message = job.error.get("message") if isinstance(job.error, dict) else None
            return "failed", progress, job.stage, None, failure_reason(code, message)
        if state != "succeeded":
            # A usable active reply resets the bound: only consecutive
            # unusable replies or collection failures end an accepted job.
            self._collect_attempts.pop(reference, None)
            self._collect_since.pop(reference, None)
            if self.timings is not None and state in ("queued", "running"):
                try:
                    execution = await self.api.video_execution(reference)
                except (ApiError, OSError):
                    execution = None
                if (
                    execution is not None
                    and execution.parameters.get("pipeline") is not None
                ):
                    # Missing task evidence after a restart means no sample,
                    # never attribution to a model's later placement.
                    if (
                        len(self._executions) >= 256
                        and reference not in self._executions
                    ):
                        self._executions.pop(next(iter(self._executions)))
                    if reference in self._executions:
                        previous = self._executions[reference]
                        if previous is None or exact_timing_key(
                            previous.identity, previous.parameters
                        ) != exact_timing_key(execution.identity, execution.parameters):
                            # A changed execution cannot attribute a whole
                            # job clock to either of its observed contexts.
                            self._executions[reference] = None
                        else:
                            self._executions[reference] = execution
                    else:
                        self._executions[reference] = execution
            if state == "cancelled":
                self._executions.pop(reference, None)
            return state, progress, job.stage, None, None
        try:
            result = await self._collect(job)
        except (ApiError, ValidationError, ValueError, OSError) as error:
            # A finished job whose clip cannot be brought home is tried again
            # for a bounded window, saying why; past it the take fails, since
            # the single worker would otherwise observe it forever and starve
            # the queue.
            return await self._bounded_failure(
                reference,
                progress,
                job.stage,
                collect_cause(error),
                transient=transient_collect_error(error),
                final=final_collect_error(error),
            )
        self._collect_attempts.pop(reference, None)
        self._collect_since.pop(reference, None)
        return (
            "succeeded",
            1.0,
            "done",
            cast("dict[str, JsonValue]", result.model_dump(mode="json")),
            None,
        )

    async def _collect(self, job: Job) -> RenderResult:
        if job.output is None:
            raise ValueError("completed job carries no output facts")
        output = job.output
        stats = job.stats
        pending = self._cleanups.get(job.id)
        if pending is not None:
            # An earlier abandonment's deletion must land before this
            # attempt publishes, or it could delete what this attempt wrote.
            await asyncio.shield(pending)
        target = self._render_path(job.id, "mp4")
        digest, size = await self.api.download(
            job.id, "video", target, expected_sha256=output.sha256
        )
        thumbnail: Path | None = None
        if output.has_thumbnail and output.thumbnail_sha256 is not None:
            # Verified like the clip, so a detached rename can only publish
            # the thumbnail the job declared; without a digest none is kept.
            thumbnail = self._render_path(job.id, "jpg")
            await self.api.download(
                job.id, "thumbnail", thumbnail, expected_sha256=output.thumbnail_sha256
            )
        if output.sha256 != digest:
            raise ApiError("downloaded clip does not match the job's digest")
        await asyncio.to_thread(self._prune, {target, thumbnail})
        await self._learn(job)
        return RenderResult(
            job_id=job.id,
            video_path=str(target),
            thumbnail_path=None if thumbnail is None else str(thumbnail),
            sha256=digest,
            size_bytes=size,
            width=output.width,
            height=output.height,
            frame_count=output.frame_count,
            fps=output.fps,
            seconds=output.seconds,
            audio_sample_rate=output.audio_sample_rate,
            audio_channels=output.audio_channels,
            steps=None if stats is None else stats.steps,
            seconds_per_step=None if stats is None else stats.seconds_per_step,
            total_generation_time=(
                None if stats is None else stats.total_generation_time
            ),
        )

    async def _learn(self, job: Job) -> None:
        """Remember how long this render took on its host, when that is certain.

        The job does not name the node that ran it, so the host is the one
        holding the card now; with more than one holding it the render cannot
        be attributed and teaches nothing. Learning is never allowed to fail a
        take: a clip that rendered and downloaded is the operator's either way.
        """
        stats, output = job.stats, job.output
        engine = None if stats is None else stats.engine
        execution = self._executions.pop(job.id, None)
        if execution is not None:
            if (
                self.timings is None
                or stats is None
                or output is None
                or stats.steps is None
                or stats.seconds_per_step is None
                or stats.total_generation_time is None
                # No sampling observed: ComfyUI returned an identical prompt's
                # cached outputs (a same-seed rerun), which times nothing.
                or stats.seconds_per_step <= 0
                or execution.model != job.model
                or execution.parameters.get("duration") != "fixed"
                or execution.parameters.get("size") != f"{output.width}x{output.height}"
                or engine is None
                or engine.pipeline != execution.parameters.get("pipeline")
                or engine.decoder != execution.parameters.get("decoder")
            ):
                return
            timing = Timing(
                job_id=job.id,
                host_key=execution.host_key,
                host=execution.host,
                model=execution.model,
                width=output.width,
                height=output.height,
                frames=output.frame_count,
                steps=stats.steps,
                passes=stats.steps,
                sampling_seconds=float(stats.seconds_per_step) * stats.steps,
                total_seconds=float(stats.total_generation_time),
                finished_at=int(time.time()),
                execution_key=exact_timing_key(
                    execution.identity, execution.parameters
                ),
            )
            try:
                await asyncio.to_thread(self.timings.record, timing)
            except OSError:
                _log.warning("an LTX timing could not be remembered")
            return
        if engine is not None and engine.pipeline is not None:
            # The legacy H3 learner has weaker attribution and a different
            # cost equation. An unproven LTX execution must not enter it.
            return
        if (
            self.timings is None
            or job.model is None
            or stats is None
            or output is None
            or engine is None
            or engine.sampler is None
            or stats.steps is None
            or stats.seconds_per_step is None
            or stats.total_generation_time is None
        ):
            return
        passes = model_passes(engine.sampler, stats.steps)
        if passes is None:
            return
        try:
            nodes, placed = await self.api.fleet()
        except (ApiError, UnusableReply, OSError):
            _log.warning("the fleet could not be read to learn a render's timing")
            return
        hosts = host_nodes(job.model, nodes, placed)
        if len(hosts) != 1:
            return
        node = hosts[0][0]
        timing = Timing(
            job_id=job.id,
            host_key=host_key(node),
            host=node.friendly_name,
            model=job.model,
            width=output.width,
            height=output.height,
            frames=output.frame_count,
            steps=stats.steps,
            passes=passes,
            sampling_seconds=float(stats.seconds_per_step) * stats.steps,
            total_seconds=float(stats.total_generation_time),
            finished_at=int(time.time()),
        )
        try:
            await asyncio.to_thread(self.timings.record, timing)
        except OSError:
            _log.warning("a render's timing could not be remembered")

    async def _bounded_failure(
        self,
        reference: str,
        progress: float | None,
        stage: str | None,
        reason: str,
        *,
        transient: bool = False,
        final: bool = False,
    ) -> Observation:
        """Report collecting, with the cause, until the window passes; then fail.

        The take stays running while it is retried, its stage naming what is
        in the way, so an operator can fix it (free the disk) before the
        window closes. Both a few attempts and the window must pass; a cause
        that is not known to clear fails after the attempts alone, and one
        that is known never to clear (a refused path, a mismatched or
        oversized clip, content the API no longer holds) fails at once.
        """
        attempts = self._collect_attempts.get(reference, 0) + 1
        self._collect_attempts[reference] = attempts
        first = self._collect_since.setdefault(reference, time.monotonic())
        if not final and (
            attempts < COLLECT_ATTEMPTS
            or (transient and time.monotonic() - first < self.collect_window_seconds)
        ):
            return (
                "running",
                progress,
                f"collecting · {reason}; trying again",
                None,
                None,
            )
        self._collect_attempts.pop(reference, None)
        self._collect_since.pop(reference, None)
        # The cleanup is owned: its future is kept and awaited by any later
        # collection of the same job, so a deletion detached by a
        # cancellation here can never remove a retry's published output.
        cleanup = asyncio.get_running_loop().run_in_executor(
            None, self._discard, reference
        )
        self._cleanups[reference] = cleanup
        cleanup.add_done_callback(lambda done: self._forget_cleanup(reference, done))
        await asyncio.shield(cleanup)
        return (
            "failed",
            progress,
            stage,
            None,
            f"the finished clip could not be collected: {reason}",
        )

    def _forget_cleanup(self, job_id: str, done: asyncio.Future[None]) -> None:
        # Only the finished cleanup drops itself: a newer one registered for
        # the same job in the meantime stays awaited.
        if self._cleanups.get(job_id) is done:
            del self._cleanups[job_id]

    def _discard(self, job_id: str) -> None:
        """Remove whatever an abandoned collection left behind for the job."""
        if not re.fullmatch(JOB_ID_PATTERN, job_id):
            return
        try:
            leftovers = [
                *self.renders.glob(f"{job_id}.mp4.*.part"),
                *self.renders.glob(f"{job_id}.jpg.*.part"),
            ]
        except OSError:
            leftovers = []
        for path in (
            self.renders / f"{job_id}.mp4",
            self.renders / f"{job_id}.jpg",
            *leftovers,
        ):
            try:
                path.unlink(missing_ok=True)
            except OSError:
                # Best effort: a directory that refuses the unlink is the
                # same fault that abandoned the collection.
                continue

    def _render_path(self, job_id: str, suffix: str) -> Path:
        """A file named by the job id, directly inside the renders directory.

        The directory is a validated real directory and the name is a bounded
        identifier, so the path is inside it by construction; an existing
        link under that name is refused rather than followed, so a job can
        publish only to its own file.
        """
        if not re.fullmatch(JOB_ID_PATTERN, job_id):
            raise RenderPathRefused("video job id cannot name a file")
        target = self.renders / f"{job_id}.{suffix}"
        if target.parent != self.renders:
            raise RenderPathRefused("video job id escapes the renders directory")
        if target.is_symlink():
            raise RenderPathRefused(
                "a render path is a link and cannot be published to"
            )
        return target

    def remove(self, job_id: str) -> None:
        """Delete one take's clip and thumbnail; the journal keeps the record.

        Raises when either cannot be removed: a take reported as deleted while
        its clip is still on disk is worse than a refusal the operator sees.
        """
        for suffix in ("mp4", "jpg"):
            self._render_path(job_id, suffix).unlink(missing_ok=True)

    def clip_of(self, job_id: str) -> Path:
        """Where a job's clip is published, by the path rules a render uses."""
        return self._render_path(job_id, "mp4")

    async def fill_thumbnail(self, job_id: str) -> Path | None:
        """Fetch the still a finished job holds, for a take recorded without one.

        Returns where it was written, or ``None`` when there is no still to be
        had: the job did not complete, carries none, or declares one without a
        digest. The bytes are verified against the digest the job declares, the
        same way a render's own thumbnail is, so a backfill cannot publish
        anything but the frame that was rendered.
        """
        job = await self.api.video(job_id)
        if job.status != "completed":
            # A job whose artifacts did not survive is still described, still
            # declares a thumbnail, and still carries its digest; only the
            # bytes are gone. Asking for them would look like an API that is
            # merely unreachable, and the take would be retried for ever.
            return None
        output = job.output
        if output is None or not output.has_thumbnail:
            return None
        if output.thumbnail_sha256 is None:
            # Without a digest there is nothing to verify against, and an
            # unverified still is not worth showing.
            return None
        target = self._render_path(job_id, "jpg")
        await self.api.download(
            job_id, "thumbnail", target, expected_sha256=output.thumbnail_sha256
        )
        return target

    def _prune(self, keep: set[Path | None]) -> None:
        """Drop the oldest clips beyond ``keep_renders``.

        Never the newest, and never one the operator asked to keep.
        """
        try:
            now = time.time()
            for part in self.renders.glob("*.part"):
                # A part left by an attempt whose cleanup never ran (a
                # process loss mid-download) is stale once it is older than
                # any download could take.
                if now - part.stat().st_mtime > STALE_PART_SECONDS:
                    part.unlink(missing_ok=True)
            clips = sorted(
                self.renders.glob("*.mp4"), key=lambda path: path.stat().st_mtime
            )
        except OSError:
            return
        surplus = len(clips) - self.keep_renders
        for clip in clips:
            if surplus <= 0:
                break
            if clip.resolve() in keep or clip.stem in self.kept():
                # `kept` holds render job ids, which is what names a clip.
                continue
            try:
                clip.unlink(missing_ok=True)
            except OSError:
                continue
            # The clip is gone, so it is counted and named whatever happens to
            # its still: a still that will not go is only a stray file.
            surplus -= 1
            if self.pruned is not None:
                try:
                    self.pruned(clip.stem)
                except OSError:
                    # The clip is gone either way; only its note did not land.
                    pass
            try:
                clip.with_suffix(".jpg").unlink(missing_ok=True)
            except OSError:
                _log.warning("a pruned take's still could not be removed")

    async def cancel(self, reference: str) -> None:
        # SDK hook: request cancellation of the exact backend reference.
        # Returning from this method does not terminalize the SDK operation;
        # the runner must still observe what Skulk says happened to the job.
        """Ask the API to stop the job."""
        await self.api.cancel_video(reference)


_TRANSIENT_ERRNOS: Final = frozenset(
    {errno.ENOSPC, errno.EDQUOT, errno.EIO, errno.EAGAIN, errno.EBUSY}
)


def final_collect_error(error: BaseException) -> bool:
    """Whether a failed collection can never succeed, so it is not retried:
    a refused path, a request the API refused, content it no longer holds,
    or content that is not the declared clip or is past the studio's bound."""
    return isinstance(
        error,
        RenderPathRefused
        | JobUnknown
        | SubmissionRejected
        | ContentMismatch
        | ContentTooLarge,
    )


def transient_collect_error(error: BaseException) -> bool:
    """Whether retrying a failed collection can succeed: a full disk freed,
    a busy device, or a passing API fault; never a final one."""
    if final_collect_error(error):
        return False
    if isinstance(error, ApiError):
        return True
    return isinstance(error, OSError) and error.errno in _TRANSIENT_ERRNOS


def collect_cause(error: BaseException) -> str:
    """Why a finished clip could not be brought home, in plain words."""
    if isinstance(error, OSError) and error.errno == errno.ENOSPC:
        return "the Studio's disk is full"
    if isinstance(error, OSError):
        return "the Studio could not write the clip"
    if isinstance(error, JobUnknown):
        return "Skulk no longer holds the finished clip"
    if isinstance(error, ContentMismatch):
        return "the finished clip did not match what Skulk reported"
    if isinstance(error, ContentTooLarge):
        return "the finished clip is larger than the Studio collects"
    if isinstance(error, ApiError):
        return "Skulk did not hand over the finished clip"
    return "the finished clip did not match what Skulk reported"


_FAILURE_REASONS = {
    "job_failed": "the render failed on the host",
    "job_cancelled": "the render was cancelled",
}


def failure_reason(code: object, message: object = None) -> str:
    """An operator-safe reason for a failed job.

    Core's own fixed failure sentences are said in plain words. Any other
    message text can carry hosts, paths, or request details, so it never
    reaches the operation status or the child's log; the job's code stands
    in for it.
    """
    known = job_failure(message)
    if known is not None:
        return known
    if isinstance(code, str) and code in _FAILURE_REASONS:
        return _FAILURE_REASONS[code]
    return "the render failed"


class AssetTooLarge(ValueError):
    """The asset exceeds what one render request may carry."""


def read_asset(directory: Path, sha256: str, allowance: int) -> tuple[str, str, bytes]:
    """Find and read one asset under the bound, hashing as it goes.

    Runs in a worker thread and owns its descriptor from open to close. The
    directory scan is bounded, the entry is opened without following links
    and must be this user's regular file, and the allowance keeps a runaway
    file from turning into unbounded disk work the caller's timeout cannot
    interrupt. Returns the entry name, its digest, and its bytes.
    """
    prefix = f"{sha256}."
    name: str | None = None
    with os.scandir(directory) as entries:
        for index, entry in enumerate(entries):
            if index >= MAX_ASSET_ENTRIES:
                break
            if entry.name.startswith(prefix) and (name is None or entry.name < name):
                name = entry.name
    if name is None:
        raise FileNotFoundError(sha256)
    path = directory / name
    # Nonblocking so an entry that is a FIFO or a device returns at once and
    # is rejected by the type check below instead of parking the worker
    # thread on an open that a cancellation cannot interrupt.
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(descriptor)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid():
            raise OSError("asset entry is not this user's regular file")
        if info.st_size > allowance:
            raise AssetTooLarge("the referenced assets exceed the request bound")
        digest = hashlib.sha256()
        buffer = bytearray()
        while True:
            chunk = os.read(descriptor, min(1 << 20, allowance - len(buffer) + 1))
            if not chunk:
                break
            if len(buffer) + len(chunk) > allowance:
                # The file grew past what fstat said: stop before holding it.
                raise AssetTooLarge("the referenced assets exceed the request bound")
            digest.update(chunk)
            buffer += chunk
    finally:
        os.close(descriptor)
    return name, digest.hexdigest(), bytes(buffer)
