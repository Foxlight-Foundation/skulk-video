"""Bounded HTTP client for the parts of the Skulk API the studio drives.

The child talks to the API the operator already runs; nothing here imports
Skulk. Every response is size-bounded and parsed into the minimal typed
facts the studio needs, so a large or odd catalog cannot exhaust the child.

This module is the application-to-Skulk boundary. It is not part of the
Capabilities SDK: a different capability can call another service, run local
work, or never contact Skulk HTTP at all. Here the catalog and /state provide
facts, /v1/videos provides asynchronous render jobs, and chat/completions
provides text rewrites. The owner control socket is a separate connection.

Read-side models project the fields Studio needs: unknown fields are ignored,
but known fields are validated strictly. Timeouts and byte/entry bounds
protect both parsing and memory use. Downloads are hashed before their
final path is published. A submit is deliberately not automatically retried:
the operation adapter must distinguish a definite rejection from a reply
lost after a job may have been accepted. These are useful client patterns;
the exact routes, limits and model projections are tied to the Skulk pin.
"""

import asyncio
import hashlib
import json
import logging
import os
import re
from collections.abc import Callable
from pathlib import Path
from typing import Annotated, Any, BinaryIO, Final, Self, cast, final
from uuid import uuid4

import httpx
from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    JsonValue,
    ValidationError,
    model_validator,
)

from .workflows import Guidance, Pipeline, known_pipeline

_log: Final = logging.getLogger(__name__)


def _known_guidance(value: object) -> object:
    """Keep the guidance fields this release reads.

    A newer Core inside the Studio's Skulk range may report more guidance
    terms. The Studio applies only those it knows, so the rest are dropped
    on reading rather than failing the card, and with it the whole catalog.
    """
    if not isinstance(value, dict):
        return value
    fields = cast("dict[object, object]", value)
    return {key: item for key, item in fields.items() if key in Guidance.model_fields}


ReadGuidance = Annotated[Guidance, BeforeValidator(_known_guidance)]
"""Guidance as Core reports it, read through the fields this release knows."""

MAX_JSON_BYTES = 4 * 1024 * 1024
MAX_DOWNLOAD_BYTES = 2 * 1024 * 1024 * 1024
REQUEST_SECONDS = 20.0
DOWNLOAD_SECONDS = 600.0
MAX_CATALOG_ENTRIES = 512
MAX_UNREADABLE_CARDS: Final = 8
"""Unreadable video cards the catalog read names; the rest are only counted
in the log."""
MAX_NODES = 64
MAX_CHAT_CHARS = 32000
"""A chat reply longer than this is not a prompt rewrite; it is refused."""
CHAT_TEXT_TASK = "TextGeneration"


class ApiError(RuntimeError):
    """The API answered with something unusable; the message is operator-safe."""


class SubmissionRejected(ApiError):
    """The API definitively refused a create request; nothing was accepted.

    `status` is the HTTP status and `detail` Core's own reason, when it gave
    one, so the person can be told what to change.
    """

    def __init__(
        self, message: str, *, status: int = 400, detail: str | None = None
    ) -> None:
        super().__init__(message)
        self.status = status
        self.detail = detail


REFUSAL_DETAIL_BYTES: Final = 4096
"""The most of a refusal's body read for its reason."""


async def _refusal_detail(response: httpx.Response) -> str | None:
    """Core's reason for a refusal: FastAPI's `detail`, or an OpenAI-shaped
    `error.message`, read within a small bound; None when there is none."""
    chunks: list[bytes] = []
    size = 0
    async for chunk in response.aiter_bytes(4096):
        chunks.append(chunk)
        size += len(chunk)
        if size >= REFUSAL_DETAIL_BYTES:
            break
    try:
        body: JsonValue = json.loads(b"".join(chunks)[:REFUSAL_DETAIL_BYTES])
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError, RecursionError):
        return None
    if not isinstance(body, dict):
        return None
    detail = body.get("detail")
    if isinstance(detail, str):
        return detail[:512]
    if isinstance(detail, list) and detail:
        first = detail[0]
        message = first.get("msg") if isinstance(first, dict) else None
        return message[:512] if isinstance(message, str) else None
    error = body.get("error")
    message = error.get("message") if isinstance(error, dict) else None
    return message[:512] if isinstance(message, str) else None


class JobUnknown(ApiError):
    """The API does not hold this job: it has expired or was never created.

    Distinct from a transport failure, because retrying cannot change it.
    """


class ContentMismatch(ApiError):
    """Downloaded bytes are not the ones the completed job declares.

    The declared digest is immutable, so fetching the same content again
    cannot match it; a caller does not retry.
    """


class ContentTooLarge(ApiError):
    """A finished clip is larger than the studio collects; fetching it again
    cannot make it smaller, so a caller does not retry."""


class UnusableReply(ApiError):
    """A reply that parsed as JSON but cannot describe what was asked for.

    Distinct from a transport or status failure: retrying the same request
    yields the same reply, so callers treat it as permanent after a bound.
    """


class ChatFailed(ApiError):
    """The chat engine failed the completion and said why.

    A non-streamed completion commits its status before the engine runs, so
    an engine failure arrives as an error envelope in a 200 body. The message
    is the engine's, bounded, and worth showing: it names the cause (a prompt
    past the context window, a server that went away) where a bare
    "unusable reply" would not.
    """


MAX_ENGINE_ERROR_CHARS = 200
"""How much of an engine's error message is carried into a refusal."""


ShortText = Annotated[str, Field(max_length=64)]
FeatureBuildIdentity = Annotated[str, Field(min_length=1, max_length=256)]
FeatureNames = Annotated[list[ShortText], Field(max_length=16)]
"""Provider-supplied tags and names, bounded so every projection fits a frame."""


Number = int | float
"""A JSON number the API may spell either way; strict mode admits both."""


class _Loose(BaseModel):
    """Read-side projection: unknown fields ignored, known fields exact.

    Strict validation keeps a coerced value (a numeric string, a "yes") out
    of planning; extra fields are ignored so the pinned contract may grow.
    """

    model_config = ConfigDict(frozen=True, strict=True, extra="ignore")


@final
class Adapter(_Loose):
    """One named LoRA of a video card."""

    name: str = Field(max_length=128)
    modes: list[ShortText] = Field(default_factory=list, max_length=8)
    steps: int | None = Field(default=None, gt=0, le=1000)
    strength: Number | None = Field(default=None, ge=0, le=100)
    video_shift: Number | None = Field(default=None, gt=0, le=1000)
    audio_shift: Number | None = Field(default=None, gt=0, le=1000)


@final
class Guide(_Loose):
    """One guide a video card derives from a control clip, as the models route says."""

    kind: ShortText
    modes: list[ShortText] = Field(default_factory=list, max_length=8)


@final
class PipelineDefaults(_Loose):
    """Bounded read-side projection of one Core workflow's sampling defaults."""

    base_steps: int = Field(ge=1, le=1000)
    sampler: str = Field(min_length=1, max_length=64)
    sampling_stage_steps: list[int] = Field(max_length=4)
    guidance: ReadGuidance | None = None


@final
class ReferenceLimits(_Loose):
    """How many attachments of each kind a card conditions on, per request.

    Core counts every attachment except a guide clip, a mask, an inpainting
    source and motion paths; a retake's or an extension's source clip counts.
    """

    max_images: int = Field(default=0, ge=0, le=10_000)
    max_videos: int = Field(default=0, ge=0, le=10_000)
    max_audio_clips: int = Field(default=0, ge=0, le=10_000)
    max_files: int | None = Field(default=None, ge=0, le=10_000)


@final
class VideoContract(_Loose):
    """The card's declared video contract as the models route projects it."""

    modes: list[ShortText] = Field(max_length=8)
    transformer_variant: str | None = Field(default=None, max_length=16)
    pipelines: list[ShortText] = Field(default_factory=list, max_length=32)
    pipeline_modes: dict[ShortText, list[ShortText]] = Field(
        default_factory=dict, max_length=32
    )
    pipeline_defaults: dict[ShortText, JsonValue] = Field(
        default_factory=dict, max_length=32
    )
    engine_feature_builds: dict[FeatureBuildIdentity, FeatureNames] = Field(
        default_factory=dict, max_length=64
    )
    decoders: list[ShortText] = Field(default_factory=list, max_length=32)
    decoder_modes: dict[ShortText, list[ShortText]] = Field(
        default_factory=dict, max_length=32
    )
    temporal_upscaling: bool = False
    temporal_upscaling_modes: list[ShortText] = Field(
        default_factory=list, max_length=3
    )
    generated_keyframes: bool = False
    automatic_duration: bool = False
    automatic_duration_modes: list[ShortText] = Field(
        default_factory=list, max_length=3
    )
    audio_conditioning: bool = False
    # Retake and extend today; a newer Core adds operations (inpainting) that
    # this release does not offer but must still read past.
    editing: list[ShortText] = Field(default_factory=list, max_length=16)
    prompt_relay: bool = False
    motion_tracks: bool = False
    inpainting: bool = False
    union_control: bool = False
    union_guides: list[Guide] = Field(default_factory=list, max_length=8)
    guidance: ReadGuidance | None = None
    sampling_stage_steps: list[int] = Field(default_factory=list, max_length=4)
    # Core refuses a job over these at create; a host that predates them
    # sends none and the plan checks nothing.
    reference_limits: ReferenceLimits | None = None
    min_seconds: int = Field(gt=0, le=3600)
    max_seconds: int = Field(gt=0, le=3600)
    fps: int = Field(gt=0, le=240)
    frame_grid_multiple: int = Field(default=1, gt=0, le=1024)
    frame_grid_offset: int = Field(default=0, ge=0, le=1024)
    canvas_multiple: int = Field(default=1, gt=0, le=4096)
    min_short_edge: int | None = Field(default=None, gt=0, le=16384)
    default_short_edge: int | None = Field(default=None, gt=0, le=16384)
    max_pixels: int | None = Field(default=None, gt=0, le=16384 * 16384)
    aspect_ratios: list[ShortText] = Field(default_factory=list, max_length=16)
    audio_output: bool = False
    default_steps: int = Field(default=20, gt=0, le=1000)
    adapters: list[Adapter] = Field(default_factory=list, max_length=64)
    # The engine settings a job accepts, as the models route publishes them.
    # A host that predates the publication sends none of them; the studio
    # then offers only the settings it already knew.
    samplers: list[ShortText] = Field(default_factory=list, max_length=64)
    default_sampler: ShortText | None = None
    schedulers: list[ShortText] = Field(default_factory=list, max_length=32)
    default_scheduler: ShortText | None = None
    video_shift: Number | None = Field(default=None, gt=0, le=1000)
    audio_shift: Number | None = Field(default=None, gt=0, le=1000)
    shift_bounds: list[Number] = Field(default_factory=list, max_length=2)
    reference_fidelities: list[ShortText] = Field(default_factory=list, max_length=4)
    default_reference_fidelity: ShortText | None = None
    # Guides a control clip can give, from a host whose core derives them;
    # an older host lists none and the studio offers no guide.
    guides: list[Guide] = Field(default_factory=list, max_length=8)
    default_guide: ShortText | None = None
    control_strength_bounds: list[Number] = Field(default_factory=list, max_length=2)
    default_control_strength: Number | None = None
    default_control_window: list[Number] = Field(default_factory=list, max_length=2)

    @model_validator(mode="after")
    def consistent_geometry(self) -> Self:
        """A card whose numbers cannot describe a render is refused at parse."""
        if self.max_seconds < self.min_seconds:
            raise ValueError("max_seconds below min_seconds")
        if self.max_pixels is not None and self.max_pixels < self.canvas_multiple**2:
            raise ValueError("pixel budget below one canvas cell")
        self.known_workflow_defaults()
        return self

    def known_workflow_defaults(self) -> dict[Pipeline, PipelineDefaults]:
        """Validate implemented defaults while retaining unfamiliar values opaquely.

        A newer Core can advertise a workflow with its own defaults shape. It
        must not disable older workflows, or become an executable request merely
        because its metadata parsed. Known defaults keep strict validation.
        """
        return {
            pipeline: PipelineDefaults.model_validate(value)
            for pipeline, value in self.pipeline_defaults.items()
            if known_pipeline(pipeline)
        }


@final
class License(_Loose):
    """Operator-facing license facts of a card."""

    name: str = Field(max_length=256)
    url: str | None = Field(default=None, max_length=2048, pattern=r"^https?://")
    notice: str | None = Field(default=None, max_length=2048)
    display_name: str | None = Field(default=None, max_length=128)


@final
class VideoModel(_Loose):
    """One video card from ``GET /v1/models``."""

    id: str = Field(max_length=256)
    family: str = Field(default="", max_length=64)
    video: VideoContract
    license: License | None = None


@final
class FleetNode(_Loose):
    """One node from ``GET /state`` with the backends it advertises."""

    node_id: str = Field(max_length=128)
    friendly_name: str = Field(max_length=128)
    backends: list[ShortText] = Field(default_factory=list, max_length=32)
    engine_builds: dict[str, str] = Field(default_factory=dict, max_length=64)
    install_id: str | None = Field(
        default=None,
        max_length=128,
        description=(
            "The host's stable installation id; the node id changes with every "
            "restart, so what is learned about a host is keyed by this."
        ),
    )


@final
class PlacedModel(_Loose):
    """One placed instance: its model, its nodes, and whether every runner is ready."""

    model_id: str = Field(max_length=256)
    node_ids: list[str] = Field(max_length=64)
    ready: bool
    failed: bool = Field(
        default=False,
        description="A runner of this placement failed: it is not coming up.",
    )
    backend: str | None = Field(default=None, max_length=64)
    engine_build: str | None = Field(
        default=None,
        max_length=512,
        description=(
            "Exact engine build recorded on this placement, "
            "independent of newer node inventory."
        ),
    )
    execution_identity: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    instance_id: str | None = Field(
        default=None,
        max_length=128,
        description="The placement's instance id, the key it has in the fleet state.",
    )
    busy: bool = Field(
        default=False, description="A runner of the placement is mid-job."
    )
    context_tokens: int | None = Field(
        default=None,
        ge=0,
        description="The placement's context window in tokens, when stated.",
    )
    system_role: str | None = Field(
        default=None,
        max_length=64,
        description="Set on fabric-managed placements such as the steward.",
    )


@final
class ChatModel(_Loose):
    """One text-generation card from ``GET /v1/models``."""

    id: str = Field(max_length=256)
    tasks: list[ShortText] = Field(default_factory=list, max_length=16)


@final
class ChatReply(_Loose):
    """What one chat completion produced: the text and its token accounting."""

    content: str = Field(max_length=MAX_CHAT_CHARS)
    finish_reason: str | None = Field(default=None, max_length=32)
    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)


class _ChatMessage(_Loose):
    content: str | None = Field(default=None, max_length=MAX_CHAT_CHARS)


class _ChatChoice(_Loose):
    message: _ChatMessage | None = None
    finish_reason: str | None = Field(default=None, max_length=32)


class _ChatUsage(_Loose):
    prompt_tokens: int | None = Field(default=None, ge=0)
    completion_tokens: int | None = Field(default=None, ge=0)


class _ChatError(_Loose):
    message: str | None = Field(default=None, max_length=MAX_CHAT_CHARS)
    code: int | None = None


class _ChatCompletion(_Loose):
    choices: list[_ChatChoice] = Field(default_factory=list, max_length=8)
    usage: _ChatUsage | None = None
    error: _ChatError | None = None


class _Identity(_Loose):
    friendlyName: str | None = Field(default=None, max_length=128)
    nodeInstallId: str | None = Field(default=None, max_length=128)


class _Resources(_Loose):
    backends: list[ShortText] = Field(default_factory=list, max_length=32)
    engineBuilds: dict[str, str] = Field(default_factory=dict, max_length=64)


class _Shards(_Loose):
    modelId: str | None = Field(default=None, max_length=256)
    nodeToRunner: dict[str, str] = Field(default_factory=dict)
    runnerToShard: dict[str, dict[str, JsonValue]] = Field(default_factory=dict)


class _Shard(_Loose):
    model_card: dict[str, JsonValue] = Field(alias="modelCard")
    resolved_backend: str | None = Field(default=None, alias="resolvedBackend")
    resolved_engine_build: str | None = Field(default=None, alias="resolvedEngineBuild")
    memory_settings: dict[str, JsonValue] | None = Field(
        default=None, alias="memorySettings"
    )


class _VideoTask(_Loose):
    command_id: str = Field(alias="commandId")
    instance_id: str = Field(alias="instanceId")
    task_params: dict[str, JsonValue] = Field(alias="taskParams")


class _InstanceBody(_Loose):
    shardAssignments: _Shards | None = None
    systemRole: str | None = None
    contextTokenLimit: int | None = None


class _Interface(_Loose):
    ipAddress: str = Field(max_length=64)


class _Network(_Loose):
    interfaces: list[_Interface] = Field(default_factory=list, max_length=256)


class _State(_Loose):
    nodeIdentities: dict[str, _Identity] = Field(default_factory=dict)
    nodeResources: dict[str, _Resources] = Field(default_factory=dict)
    nodeNetwork: dict[str, _Network] = Field(default_factory=dict)
    instances: dict[str, dict[str, JsonValue]] = Field(default_factory=dict)
    runners: dict[str, JsonValue] = Field(default_factory=dict)
    tasks: dict[str, dict[str, JsonValue]] = Field(default_factory=dict)


@final
class VideoExecution(_Loose):
    """An actual task's single-host execution, proven by its bound shard."""

    identity: str = Field(pattern=r"^[a-f0-9]{64}$")
    host_key: str
    host: str
    model: str
    parameters: dict[str, JsonValue]


def _execution_identity(
    state: _State, instance: _InstanceBody
) -> tuple[str | None, str | None]:
    """Fingerprint the installed engine and entire bound card on one stable host."""
    shards = instance.shardAssignments
    if (
        instance.systemRole is not None
        or shards is None
        or len(shards.nodeToRunner) != 1
    ):
        return None, None
    node_id, runner_id = next(iter(shards.nodeToRunner.items()))
    tagged = shards.runnerToShard.get(runner_id, {})
    if len(tagged) != 1:
        return None, None
    try:
        shard = _Shard.model_validate(next(iter(tagged.values())))
    except ValidationError:
        return None, None
    backend = shard.resolved_backend
    node = state.nodeIdentities.get(node_id)
    resources = state.nodeResources.get(node_id)
    if (
        backend is None
        or node is None
        or node.nodeInstallId is None
        or resources is None
    ):
        return None, backend
    engine = backend.split("-", 1)[0]
    # A node may install a newer runtime while this instance retains its old
    # stamped bytes. Only unstamped legacy timing falls back to node facts.
    build = (
        shard.resolved_engine_build
        or resources.engineBuilds.get(backend)
        or resources.engineBuilds.get(engine)
    )
    if not build:
        return None, backend
    payload = {
        "host": node.nodeInstallId,
        "backend": backend,
        "build": build,
        "card": shard.model_card,
        "memory": shard.memory_settings,
    }
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest(), backend


def _instance_engine_build(instance: _InstanceBody) -> str | None:
    """Read a single-host instance's own stamp without using live node inventory."""
    assignments = instance.shardAssignments
    if assignments is None or len(assignments.nodeToRunner) != 1:
        return None
    runner = next(iter(assignments.nodeToRunner.values()))
    tagged = assignments.runnerToShard.get(runner, {})
    if len(tagged) != 1:
        return None
    try:
        build = _Shard.model_validate(next(iter(tagged.values()))).resolved_engine_build
    except ValidationError:
        return None
    return build if build is not None and len(build) <= 512 else None


class _ModelList(_Loose):
    data: list[JsonValue] = Field(default_factory=list)


JOB_ID_PATTERN = r"^[A-Za-z0-9._-]{1,128}$"
"""Job ids name files under the studio root, so they are bounded identifiers
with no separators; the API issues UUIDs."""


@final
class JobOutput(_Loose):
    """Container facts of a completed job; every fact a result needs is required."""

    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    size_bytes: int = Field(ge=0)
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    frame_count: int = Field(gt=0)
    fps: Number = Field(gt=0)
    seconds: Number = Field(gt=0)
    audio_sample_rate: int | None = Field(default=None, gt=0)
    audio_channels: int | None = Field(default=None, gt=0)
    has_thumbnail: bool = False
    thumbnail_sha256: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")


@final
class JobEngine(_Loose):
    """What a render actually ran with, as the host records it.

    Every field is optional: an older host records none of them, and a
    reader compares only what is there rather than trusting what it asked
    for. The request may leave a value to the adapter or the card, so this is
    the only place the resolved value can be read.
    """

    sampler: ShortText | None = None
    pipeline: ShortText | None = None
    decoder: ShortText | None = None
    guidance: ReadGuidance | None = None
    scheduler: ShortText | None = None
    steps: int | None = Field(default=None, gt=0)
    seed: int | None = Field(default=None, ge=0)
    """The noise seed the render drew from, resolved when the request gave none."""
    video_shift: Number | None = None
    audio_shift: Number | None = None
    adapter: str | None = Field(default=None, max_length=128)
    adapter_strength: Number | None = None
    width: int | None = Field(default=None, gt=0)
    height: int | None = Field(default=None, gt=0)
    frame_count: int | None = Field(default=None, gt=0)
    reference_fidelity: ShortText | None = None
    styles: list[ShortText] = Field(default_factory=list, max_length=8)
    codec: ShortText | None = None
    control_inputs: list[ShortText] = Field(default_factory=list, max_length=4)
    """The ControlNet inputs the render read: ``control``, ``mask``, ``source``."""
    control_strength: Number | None = None
    control_start: Number | None = None
    control_end: Number | None = None


@final
class JobStats(_Loose):
    """Runner timing of a completed job, and what it ran with."""

    steps: int | None = Field(default=None, gt=0)
    seconds_per_step: Number | None = Field(default=None, ge=0)
    total_generation_time: Number | None = Field(default=None, ge=0)
    peak_memory_bytes: int | None = Field(default=None, ge=0)
    engine: JobEngine | None = None


@final
class Job(_Loose):
    """The video job object, the fields the studio reads."""

    id: str = Field(pattern=JOB_ID_PATTERN)
    model: str | None = Field(default=None, max_length=256)
    """The card the job was placed on."""
    status: str
    progress: int | None = None
    stage: str | None = None
    error: dict[str, Any] | None = None
    output: JobOutput | None = None
    stats: JobStats | None = None


READY_STATE = "RunnerReady"
RUNNING_STATE = "RunnerRunning"
FAILED_STATE = "RunnerFailed"
SERVING_STATES = frozenset({READY_STATE, RUNNING_STATE})
"""Runner states in which the model is loaded and the runner takes work: ready,
or running a job (the next one queues behind it). Loading, warming up, and
shutting down are not serving."""
SUPPORTED_MODES = frozenset({"t2va", "fl2va", "ref2va"})
"""Generation modes this release can plan and submit."""


def _runner_tag(status: JsonValue) -> str | None:
    """The runner variant's tag: a bare tag or a single-key tagged object."""
    if isinstance(status, str):
        return status
    if isinstance(status, dict) and len(status) == 1:
        return next(iter(status))
    return None


def is_ready(status: JsonValue) -> bool:
    """Serving: the ready or running runner variant, exactly tagged.

    A runner mid-render still holds the model; a plan against it is valid
    and the render queues behind the one in flight, so the Studio reports it
    as ready and busy rather than as not placed.
    """
    return _runner_tag(status) in SERVING_STATES


def is_busy(status: JsonValue) -> bool:
    """The running runner variant: a job is in flight on it."""
    return _runner_tag(status) == RUNNING_STATE


def _create_private(path: Path) -> BinaryIO:
    """Create ``path`` anew as an owner-only regular file, never through a link."""
    try:
        path.unlink(missing_ok=True)  # removes a stale part or a planted link itself
    except IsADirectoryError as error:
        raise ApiError("partial download path is a directory") from error
    descriptor = os.open(
        path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600
    )
    return os.fdopen(descriptor, "wb")


def _discard_created(path: Path) -> Callable[[asyncio.Future[BinaryIO]], None]:
    """A done-callback that closes and removes a partial file nobody awaited."""

    def discard(done: asyncio.Future[BinaryIO]) -> None:
        if done.cancelled() or done.exception() is not None:
            return
        _close_and_unlink(done.result(), path)

    return discard


def _close_and_unlink(handle: BinaryIO, path: Path) -> None:
    """Close an abandoned download and remove its partial file, best effort."""
    try:
        handle.close()
    finally:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


async def _read_bounded(response: httpx.Response) -> bytes:
    """Read a streamed body up to the JSON bound; stop reading past it."""
    chunks: list[bytes] = []
    size = 0
    async for chunk in response.aiter_bytes(65536):
        size += len(chunk)
        if size > MAX_JSON_BYTES:
            raise ApiError("API response exceeds the studio's bound")
        chunks.append(chunk)
    return b"".join(chunks)


def _decode(raw: bytes) -> JsonValue:
    try:
        return json.loads(raw)
    except (
        json.JSONDecodeError,
        UnicodeDecodeError,
        ValueError,
        RecursionError,
    ) as error:
        raise ApiError("API response is not JSON") from error


@final
class SkulkApi:
    """One base URL, bounded requests, typed reads."""

    def __init__(self, base_url: str, client: httpx.AsyncClient | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self._client = client or httpx.AsyncClient(
            base_url=self.base_url, timeout=REQUEST_SECONDS, follow_redirects=False
        )
        self.unreadable_cards: tuple[str, ...] = ()
        """Video cards the last catalog read skipped because this release
        cannot describe them, by model ID."""

    async def close(self) -> None:
        """Close the underlying connection pool."""
        await self._client.aclose()

    async def video_models(self) -> list[VideoModel]:
        """Video cards in the catalog, from the models route's ``video`` section."""
        status, body = await self._get_json("/v1/models")
        if status != 200:
            raise ApiError(f"models route answered {status}")
        try:
            listing = _ModelList.model_validate(body)
        except ValidationError as error:
            raise ApiError("models route returned no list") from error
        models: list[VideoModel] = []
        unreadable: list[str] = []
        for entry in listing.data[:MAX_CATALOG_ENTRIES]:
            if isinstance(entry, dict) and entry.get("video"):
                try:
                    model = VideoModel.model_validate(entry)
                except ValidationError:
                    # A card a newer Core describes in ways this release cannot
                    # read is passed over and named, so it cannot take every
                    # other card's plans and renders down with it.
                    name = entry.get("id")
                    unreadable.append(
                        name[:128] if isinstance(name, str) and name else "unnamed"
                    )
                    continue
                if not any(mode in SUPPORTED_MODES for mode in model.video.modes):
                    # A card serving only modes this release does not know is
                    # not a video card for the studio's purposes.
                    continue
                models.append(model)
        named = tuple(unreadable[:MAX_UNREADABLE_CARDS])
        if named != self.unreadable_cards and unreadable:
            _log.warning(
                "skipped %d video card(s) this release cannot read: %s",
                len(unreadable),
                ", ".join(named),
            )
        self.unreadable_cards = named
        return models

    async def chat_models(self) -> list[ChatModel]:
        """Text-generation cards in the catalog, in catalog order."""
        status, body = await self._get_json("/v1/models")
        if status != 200:
            raise ApiError(f"models route answered {status}")
        try:
            listing = _ModelList.model_validate(body)
        except ValidationError as error:
            raise ApiError("models route returned no list") from error
        models: list[ChatModel] = []
        for entry in listing.data[:MAX_CATALOG_ENTRIES]:
            if not isinstance(entry, dict):
                continue
            try:
                model = ChatModel.model_validate(entry)
            except ValidationError:
                # A card the projection cannot read is not a chat candidate;
                # unlike a video card it decides nothing the studio submits.
                continue
            if CHAT_TEXT_TASK in model.tasks:
                models.append(model)
        return models

    async def chat_models_and_fleet(
        self,
    ) -> tuple[list[ChatModel], list[FleetNode], list[PlacedModel]]:
        """The chat catalog and the fleet at once; structured like the video read."""
        try:
            async with asyncio.TaskGroup() as group:
                catalog = group.create_task(self.chat_models())
                fleet = group.create_task(self.fleet())
        except* Exception as errors:
            raise errors.exceptions[0] from None
        nodes, placed = fleet.result()
        return catalog.result(), nodes, placed

    async def chat_completion(
        self,
        model: str,
        messages: list[dict[str, str]],
        *,
        max_tokens: int,
        temperature: float,
        timeout_seconds: float,
    ) -> ChatReply:
        """One non-streamed chat completion; the reply is bounded and typed.

        A definite refusal (a 4xx other than the transient ones) is a
        :class:`SubmissionRejected`; anything else that is not a usable
        completion is an :class:`ApiError`.
        """
        request = self._client.build_request(
            "POST",
            "/v1/chat/completions",
            json={
                "model": model,
                "messages": messages,
                "stream": False,
                "max_tokens": max_tokens,
                "temperature": temperature,
            },
            timeout=timeout_seconds,
        )
        try:
            response = await self._client.send(request, stream=True)
        except httpx.HTTPError as error:
            raise ApiError("the Skulk API could not be reached") from error
        try:
            if response.status_code != 200:
                if 400 <= response.status_code < 500 and response.status_code not in (
                    408,
                    425,
                    429,
                ):
                    raise SubmissionRejected(
                        f"chat completion refused ({response.status_code})"
                    )
                raise ApiError(f"chat completion refused ({response.status_code})")
            raw = await _read_bounded(response)
        finally:
            await response.aclose()
        try:
            completion = _ChatCompletion.model_validate(_decode(raw))
        except ValidationError as error:
            raise UnusableReply("chat completion reply is not usable") from error
        if completion.error is not None:
            # The engine's own words, bounded: the status was already 200
            # when the runner failed, so the envelope is the only account.
            reason = " ".join((completion.error.message or "").split())
            raise ChatFailed(
                "the chat model failed: "
                + (reason[:MAX_ENGINE_ERROR_CHARS] or "no reason given")
            )
        if not completion.choices or completion.choices[0].message is None:
            raise UnusableReply("chat completion carried no message")
        content = completion.choices[0].message.content
        if content is None or not content.strip():
            raise UnusableReply("chat completion carried no text")
        usage = completion.usage
        return ChatReply(
            content=content,
            finish_reason=completion.choices[0].finish_reason,
            input_tokens=usage.prompt_tokens if usage else None,
            output_tokens=usage.completion_tokens if usage else None,
        )

    async def catalog_and_fleet(
        self,
    ) -> tuple[list[VideoModel], list[FleetNode], list[PlacedModel]]:
        """Both reads at once, so a plan costs one round trip's worth of waiting.

        Structured: a failure on one side cancels and awaits the other, so no
        request outlives the call that started it.
        """
        try:
            async with asyncio.TaskGroup() as group:
                catalog = group.create_task(self.video_models())
                fleet = group.create_task(self.fleet())
        except* Exception as errors:
            raise errors.exceptions[0] from None
        nodes, placed = fleet.result()
        return catalog.result(), nodes, placed

    async def host_addresses(self, node_id: str) -> list[str]:
        """The addresses Skulk reports on one node's interfaces, in its order.

        Empty when the node is unknown to the fleet or reports no network.
        """
        status, body = await self._get_json("/state")
        if status != 200:
            raise ApiError(f"state route answered {status}")
        try:
            state = _State.model_validate(body)
        except ValidationError as error:
            raise ApiError("state route returned no object") from error
        network = state.nodeNetwork.get(node_id)
        if network is None:
            return []
        return [interface.ipAddress for interface in network.interfaces]

    async def fleet(self) -> tuple[list[FleetNode], list[PlacedModel]]:
        """Nodes with their advertised backends, and the placed instances."""
        status, body = await self._get_json("/state")
        if status != 200:
            raise ApiError(f"state route answered {status}")
        try:
            state = _State.model_validate(body)
        except ValidationError as error:
            raise ApiError("state route returned no object") from error
        try:
            nodes = [
                FleetNode(
                    node_id=node_id,
                    friendly_name=identity.friendlyName or node_id,
                    install_id=identity.nodeInstallId,
                    engine_builds=state.nodeResources.get(
                        node_id, _Resources()
                    ).engineBuilds,
                    backends=list(
                        state.nodeResources.get(node_id, _Resources()).backends
                    ),
                )
                for node_id, identity in list(state.nodeIdentities.items())[:MAX_NODES]
            ]
        except ValidationError as error:
            raise UnusableReply(
                "state route names a node the studio cannot use"
            ) from error
        placed: list[PlacedModel] = []
        for instance_id, tagged in list(state.instances.items())[:MAX_NODES]:
            # The pinned public contract wraps each instance in one tag
            # (its kind); the body carries the assignments.
            if len(tagged) != 1:
                continue
            raw = next(iter(tagged.values()))
            try:
                body = _InstanceBody.model_validate(raw)
            except ValidationError:
                continue
            shards = body.shardAssignments
            if shards is None or shards.modelId is None:
                continue
            node_ids = list(shards.nodeToRunner)[:64]
            ready = bool(node_ids) and all(
                is_ready(state.runners.get(runner))
                for runner in shards.nodeToRunner.values()
            )
            busy = any(
                is_busy(state.runners.get(runner))
                for runner in shards.nodeToRunner.values()
            )
            failed = any(
                _runner_tag(state.runners.get(runner)) == FAILED_STATE
                for runner in shards.nodeToRunner.values()
            )
            try:
                execution_identity, backend = _execution_identity(state, body)
                placed.append(
                    PlacedModel(
                        model_id=shards.modelId,
                        node_ids=node_ids,
                        ready=ready,
                        failed=failed,
                        backend=backend,
                        engine_build=_instance_engine_build(body),
                        execution_identity=execution_identity,
                        # An id past the bound is not worth failing the
                        # whole fleet read over; the placement just has none.
                        instance_id=instance_id if len(instance_id) <= 128 else None,
                        busy=busy,
                        context_tokens=body.contextTokenLimit,
                        system_role=body.systemRole,
                    )
                )
            except ValidationError as error:
                raise UnusableReply(
                    "state route names a placement the studio cannot use"
                ) from error
        return nodes, placed

    async def video_execution(self, job_id: str) -> VideoExecution | None:
        """Resolve an observed job to its actual task, card and installed engine.

        Missing or ambiguous evidence teaches no timing. In particular a later
        placement of the same model cannot stand in for a deleted task.
        """
        status, raw = await self._get_json("/state")
        if status != 200:
            raise ApiError(f"state route answered {status}")
        try:
            state = _State.model_validate(raw)
        except ValidationError as error:
            raise UnusableReply("state route returned no object") from error
        matches: list[_VideoTask] = []
        for tagged in state.tasks.values():
            if "VideoGeneration" not in tagged or len(tagged) != 1:
                continue
            try:
                task = _VideoTask.model_validate(tagged["VideoGeneration"])
            except ValidationError:
                continue
            if task.command_id == job_id:
                matches.append(task)
        if len(matches) != 1:
            return None
        task = matches[0]
        tagged_instance = state.instances.get(task.instance_id, {})
        if len(tagged_instance) != 1:
            return None
        try:
            instance = _InstanceBody.model_validate(
                next(iter(tagged_instance.values()))
            )
        except ValidationError:
            return None
        identity, _backend = _execution_identity(state, instance)
        shards = instance.shardAssignments
        if (
            identity is None
            or shards is None
            or task.task_params.get("model") != shards.modelId
        ):
            return None
        node_id = next(iter(shards.nodeToRunner))
        node = state.nodeIdentities[node_id]
        return VideoExecution(
            identity=identity,
            host_key=node.nodeInstallId or node_id,
            host=node.friendlyName or node_id,
            model=shards.modelId or "",
            parameters=task.task_params,
        )

    async def _get_json(self, path: str) -> tuple[int, JsonValue]:
        """GET one route with a streamed, bounded body."""
        try:
            async with self._client.stream("GET", path) as response:
                if response.status_code != 200:
                    return response.status_code, None
                raw = await _read_bounded(response)
        except httpx.HTTPError as error:
            raise ApiError("the Skulk API could not be reached") from error
        return response.status_code, _decode(raw)

    async def create_video(
        self,
        fields: dict[str, JsonValue],
        files: list[tuple[str, tuple[str, bytes]]],
    ) -> Job:
        """Submit one job; multipart when attachments are present.

        Attachments arrive as verified in-memory snapshots, so the bytes
        uploaded are the bytes hashed and no file is read on the event loop.
        """
        handles = files
        try:
            request = (
                self._client.build_request(
                    "POST",
                    "/v1/videos",
                    data={
                        key: (
                            [str(item) for item in value]
                            if isinstance(value, list)
                            else json.dumps(value)
                            if isinstance(value, dict)
                            else str(value)
                        )
                        for key, value in fields.items()
                        if value is not None
                    },
                    files=handles,
                    timeout=DOWNLOAD_SECONDS,
                )
                if handles
                else self._client.build_request("POST", "/v1/videos", json=fields)
            )
            try:
                response = await self._client.send(request, stream=True)
            except httpx.HTTPError as error:
                raise ApiError("the Skulk API could not be reached") from error
            try:
                if response.status_code not in (200, 201):
                    if (
                        400 <= response.status_code < 500
                        and response.status_code
                        not in (
                            408,
                            425,
                            429,
                        )
                    ) or response.status_code == 503:
                        # A definite refusal: the request was read and
                        # declined, so no job exists to reconcile. Core
                        # answers 503 before it creates a job when the node
                        # has as many in flight as it takes.
                        raise SubmissionRejected(
                            f"video job refused ({response.status_code})",
                            status=response.status_code,
                            detail=await _refusal_detail(response),
                        )
                    raise ApiError(f"video job refused ({response.status_code})")
                raw = await _read_bounded(response)
            finally:
                await response.aclose()
        finally:
            del handles
        try:
            return Job.model_validate(_decode(raw))
        except ValidationError as error:
            raise ApiError("video job reply is not a usable job") from error

    async def video(self, job_id: str) -> Job:
        """Poll one job; the reply must describe the job that was asked for."""
        if not re.fullmatch(JOB_ID_PATTERN, job_id):
            raise ApiError("video job reference is not a valid job id")
        status, body = await self._get_json(f"/v1/videos/{job_id}")
        if status == 404:
            raise JobUnknown("video job is unknown to the API")
        if status != 200:
            raise ApiError(f"video job poll answered {status}")
        try:
            job = Job.model_validate(body)
        except ValidationError as error:
            raise UnusableReply("video job reply is not a usable job") from error
        if job.id != job_id:
            raise UnusableReply("video job reply names another job")
        return job

    async def cancel_video(self, job_id: str) -> None:
        """Ask the API to stop a job; acceptance only."""
        try:
            async with self._client.stream(
                "POST", f"/v1/videos/{job_id}/cancel"
            ) as response:
                # Only the status matters; the body is never read into memory.
                if response.status_code not in (200, 404, 409):
                    raise ApiError(f"video job cancel answered {response.status_code}")
        except httpx.HTTPError as error:
            raise ApiError("the Skulk API could not be reached") from error

    async def download(
        self,
        job_id: str,
        variant: str,
        target: Path,
        expected_sha256: str | None = None,
    ) -> tuple[str, int]:
        """Stream one content variant to ``target``; returns its digest and size.

        With ``expected_sha256`` the bytes are verified before the partial
        file is published, so a rename detached by a cancellation can only
        ever publish verified content.
        """
        digest = hashlib.sha256()
        size = 0
        try:
            async with self._client.stream(
                "GET",
                f"/v1/videos/{job_id}/content",
                params={"variant": variant},
                timeout=DOWNLOAD_SECONDS,
            ) as response:
                if response.status_code in (404, 410):
                    # The job is described but its bytes are gone; asking
                    # again cannot bring them back.
                    raise JobUnknown("video content is no longer held")
                if response.status_code != 200:
                    raise ApiError(f"video content answered {response.status_code}")
                # A part name unique to this attempt: a rename detached by a
                # cancellation can only ever move this attempt's own file,
                # never a later attempt's, and both hold the same verified
                # clip when both complete.
                temporary = target.with_name(f"{target.name}.{uuid4().hex}.part")
                # Disk work runs off the loop: the same loop answers the
                # owner's health challenges while a clip streams in. The
                # partial file is created fresh without following links, so
                # a planted symlink under that name cannot redirect the write.
                creating = asyncio.get_running_loop().run_in_executor(
                    None, _create_private, temporary
                )
                try:
                    handle = await asyncio.shield(creating)
                except asyncio.CancelledError:
                    # The thread may still create the file after this point;
                    # whatever it produces is closed and removed when it lands.
                    creating.add_done_callback(_discard_created(temporary))
                    raise
                try:
                    async for chunk in response.aiter_bytes(1 << 20):
                        size += len(chunk)
                        if size > MAX_DOWNLOAD_BYTES:
                            raise ContentTooLarge(
                                "video content exceeds the studio's bound"
                            )
                        digest.update(chunk)
                        await asyncio.to_thread(handle.write, chunk)
                    # The close (a flush of a large buffer) is inside the same
                    # guard: a cancellation here also ends in close-then-unlink.
                    await asyncio.to_thread(handle.close)
                except asyncio.CancelledError:
                    # A cancelled write may still be running in its thread and
                    # holds the writer's lock; closing must not wait on it, so
                    # close-then-unlink is handed to the executor as one job
                    # (it runs after the detached write) and not awaited.
                    _ = asyncio.get_running_loop().run_in_executor(
                        None, _close_and_unlink, handle, temporary
                    )
                    raise
                except BaseException:
                    await asyncio.to_thread(_close_and_unlink, handle, temporary)
                    raise
                if (
                    expected_sha256 is not None
                    and digest.hexdigest() != expected_sha256
                ):
                    await asyncio.to_thread(temporary.unlink, True)
                    raise ContentMismatch(
                        "downloaded content does not match the job's digest"
                    )
                await asyncio.to_thread(temporary.replace, target)
        except httpx.HTTPError as error:
            raise ApiError("the Skulk API could not be reached") from error
        return digest.hexdigest(), size
