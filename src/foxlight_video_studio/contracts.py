"""Public contracts of the Video Studio child: settings, descriptors, manifest.

Every schema the manifest carries is generated from the models here, so the
release builder can prove that a signed manifest matches the packaged child
(the same rule the RunPod lifecycle child follows).

For a first read, follow ``RenderRequest`` -> ``RenderPlan`` ->
``RenderResult`` -> ``build_descriptors`` -> ``build_manifest``. An SDK
``Contract`` supplies strict, immutable Pydantic validation; the fields and
cross-field validators below supply Studio's domain rules. Short descriptors
use ``Descriptor`` directly. Long render/refine work uses the SDK's
``operation_descriptor`` to publish the standard operation envelope around
application-specific input and result types.

The manifest is what the owner admits and the publisher signs: action
identities, executable digest, effect policy, settings, surfaces and bounds.
It is generated, not a handwritten second specification. The SDK defaults
this pin to protocol 4 and every Skulk 2.x from 2.0.1 (``>=2.0.1,<3``);
Studio still declares unary actions.

Schema descriptions are part of that contract. Pydantic exports class
docstrings and Field descriptions into JSON Schema, so changing them can
change descriptor revisions. Use ordinary comments for teaching notes when
no contract change is intended. Export ``schemas/`` and regenerate web types
when deliberately changing a contract. The prose in the module docstring is
an orientation guide; it is not included as a contract model description.
"""

import re
from typing import Final, Literal, Self, final
from urllib.parse import urlsplit

from pydantic import Field, JsonValue, field_validator, model_validator
from skulk_capability_sdk.contracts import (
    Bounds,
    Contract,
    Descriptor,
    Digest,
    Manifest,
    OperationBounds,
    StewardExposure,
    Surface,
)
from skulk_capability_sdk.operations import operation_descriptor

from .guides import GuideName
from .reach import FABRIC, LOOPBACK
from .workflows import Decoder, Guidance, Pipeline, WorkflowDefaults, WorkflowSettings

BUNDLE_ID = "foxlight.video-studio"
BUNDLE_VERSION = "0.2.0"
TITLE = "Skulk Video Studio"
MODEL_DISPLAY_NAME = "MiniMax H3"
"""The MiniMax H3 Community License requires this name shown prominently in
a product UI; every operator-facing projection of the studio carries it."""

PLAN_ID = "video.plan"
RENDER_ID = "video.render"
READINESS_ID = "video.readiness"
REFINE_ID = "video.refine"
ASSETS_ID = "video.assets"
TAKES_ID = "video.takes"
DESCRIPTOR_VERSION = "1.0.0"

STUDIO_SURFACE = "studio"
COMFY_SURFACE = "comfy"

VideoMode = Literal["t2va", "fl2va", "ref2va"]
CanvasEdge = Literal["trained", "draft"]
ReferenceSizing = Literal["match", "max"]
"""How a reference render sizes its reference images: ``match`` scales each
to the canvas's area, ``max`` keeps them at the reference pipeline's full
resolution (ComfyUI's own two choices)."""
ShiftSource = Literal["request", "adapter", "card", "model"]
"""Where a plan's sigma shift came from: the request, the adapter's own, the
card's trained value, or the model's built-in value when none of them set it."""
SHIFT_BOUNDS: Final = (0.01, 100.0)
"""The range ComfyUI's H3 shift node accepts for either shift."""
ReferenceRole = Literal[
    "first_frame",
    "last_frame",
    "keyframe",
    "reference",
    "control",
    "mask",
    "source",
    "motion_tracks",
]
"""What an attachment does. The first three anchor frames and ``reference``
conditions content. Structural roles are family-specific: ``control`` is
an ordinary clip whose motion or structure the render follows, through a
guide it derives (``GuideKind``); ``mask`` is a picture or clip whose white
marks the region to regenerate; ``source`` is the clip that region is cut
from, read only behind a mask. ``motion_tracks`` carries validated path JSON."""
STEERING_ROLES: Final[frozenset[ReferenceRole]] = frozenset(
    {"control", "mask", "source", "motion_tracks"}
)
"""Structural roles; none decides the generation mode, and the
prompt's labels name none of them."""
GuideKind = Literal["pose", "depth", "edges"]
"""What a render derives from its control clip to steer by: the figures'
whole-body pose, the scene's depth, or its edges."""
CONTROL_STRENGTH_MAX: Final = 10.0
"""The engine's upper bound on ControlNet strength."""
MAX_KEYFRAMES = 8
"""Timed keyframes per render; each anchors one frame of the clip."""
MAX_PROMPT_CHARS = 8000
MAX_REFERENCES = 16
MAX_REFINED_CHARS = 12000
"""A rewritten prompt is bounded above the request bound: the guides ask for
350 to 500 words of description plus the sound sections."""
MAX_LISTED_ASSETS = 200
"""Assets one listing carries; the reply must fit the wire frame."""
AssetKind = Literal["image", "video", "audio", "data"]
AssetsVerb = Literal["list", "import", "take", "label", "remove"]
TakesVerb = Literal["list", "keep", "forget", "delete"]


@final
class StudioSettings(Contract):
    """Ordinary configuration of the studio node; no secrets live here."""

    # Authoring pattern: the manifest publishes this schema and the owner
    # supplies validated values in Startup.configuration. Studio revalidates
    # them at its boundary. This is not a credential store or a web settings
    # endpoint; applications needing secrets must use a separate credential
    # design instead of adding tokens to ordinary configuration fields.

    skulk_api_url: str = Field(
        default="http://127.0.0.1:52415",
        min_length=1,
        max_length=256,
        description=(
            "Base URL of the Skulk API this studio drives, scheme and host only. "
            "The default is the node the capability is installed beside."
        ),
    )
    default_model: str | None = Field(
        default=None,
        max_length=256,
        description=(
            "Video model card the studio renders on when a request names none; "
            "unset selects a ready supported video card, else the first available card."
        ),
    )
    render_timeout_seconds: int = Field(
        # The longest the release allows: a render that makes progress is
        # never cut off, since a 10 s clip at full size runs for hours on an
        # APU. The bound only stops one that never ends; lower it to cap.
        default=86400,
        ge=60,
        le=86400,
        description=(
            "Wall-clock bound for one render before the studio cancels it. "
            "The default is the longest the release allows."
        ),
    )
    keep_renders: int = Field(
        default=32,
        ge=1,
        le=1024,
        description="Finished clips kept on this host; older ones are removed.",
    )
    refine_model: str | None = Field(
        default=None,
        max_length=256,
        description=(
            "Chat model card that rewrites prompts; unset means the first "
            "text-generation card the fleet holds ready."
        ),
    )
    refine_timeout_seconds: int = Field(
        default=600,
        ge=30,
        le=3600,
        description="Wall-clock bound for one prompt refinement.",
    )
    page_reach: str = Field(
        default=FABRIC,
        min_length=1,
        max_length=253,
        description=(
            "Where the Studio page can be opened from. `fabric` serves it to "
            "the host's tailnet: on the Tailscale address Skulk gives the host, "
            "and on 127.0.0.1, for callers on the tailnet or the host only. On a "
            "host Skulk gives no such address, it serves every interface and "
            "links the host's tailnet address, else its LAN address, as Skulk "
            "reports them. `loopback` serves it on 127.0.0.1 for a browser on "
            "the host only; any other value is a host name or IPv4 address to "
            "serve on every interface and link as given."
        ),
    )
    comfy_url: str | None = Field(
        default=None,
        max_length=512,
        description=(
            "Link to the render host's ComfyUI page for the comfy surface, when "
            "the operator has one; the engine binds loopback on the render host, "
            "so the link opens only from a browser there or through the "
            "operator's own tunnel. Unset leaves the surface not ready."
        ),
    )

    @field_validator("page_reach")
    @classmethod
    def page_reach_is_a_mode_or_a_host(cls, value: str) -> str:
        """`loopback`, `fabric`, or a host name or IPv4 address to link."""
        if value in (LOOPBACK, FABRIC):
            return value
        if not re.fullmatch(r"[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?", value):
            raise ValueError(
                "page_reach must be loopback, fabric, or a host name or IPv4 address"
            )
        return value

    @field_validator("comfy_url")
    @classmethod
    def comfy_url_is_a_plain_link(cls, value: str | None) -> str | None:
        """An explicit http(s) link with no credentials, query, or fragment."""
        if value is None:
            return None
        parts = urlsplit(value)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise ValueError("the ComfyUI link must be an http or https URL")
        if "@" in parts.netloc:
            raise ValueError("the ComfyUI link must not embed credentials")
        if parts.query or parts.fragment or value.rstrip().endswith(("?", "#")):
            raise ValueError("the ComfyUI link must not carry a query or fragment")
        try:
            port = parts.port
        except ValueError as error:
            raise ValueError("the ComfyUI link port is not valid") from error
        if not parts.hostname or (port is not None and not 1 <= port <= 65535):
            raise ValueError("the ComfyUI link needs a host and a valid port")
        return value

    @field_validator("skulk_api_url")
    @classmethod
    def api_url_is_an_authority(cls, value: str) -> str:
        """Scheme and host with an optional valid port; nothing else."""
        parts = urlsplit(value)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            raise ValueError("the API URL must be http or https with a host")
        if parts.path not in ("", "/") or parts.query or parts.fragment:
            raise ValueError("the API URL carries no path, query, or fragment")
        if parts.username is not None or parts.password is not None:
            raise ValueError("the API URL must not embed credentials")
        try:
            port = parts.port
        except ValueError as error:
            raise ValueError("the API port must be 1 to 65535") from error
        if port is not None and not 1 <= port <= 65535:
            raise ValueError("the API port must be 1 to 65535")
        return value.rstrip("/")


@final
class Reference(Contract):
    """One conditioning attachment, addressed by the asset it was stored as."""

    role: ReferenceRole
    asset_sha256: Digest = Field(
        description="SHA-256 of an asset in the studio's asset library."
    )
    at_seconds: float | None = Field(
        default=None,
        ge=0,
        le=120,
        description=(
            "Time into the clip a keyframe anchors; required for that role and "
            "absent for every other. The engine snaps it to the nearest frame."
        ),
    )

    @model_validator(mode="after")
    def keyframes_carry_a_time(self) -> Self:
        """A timed keyframe names its time; no other role does."""
        if (self.role == "keyframe") != (self.at_seconds is not None):
            raise ValueError("a keyframe carries at_seconds and no other role does")
        return self


@final
class RenderRequest(WorkflowSettings):
    """What the studio renders; validated against the card before submission."""

    # Shape validation happens here; fleet/card-dependent validation happens
    # in planning.py with current external facts. Valid shape does not prove
    # that a model is placed or its engine accepts the choice. Optional
    # plan_digest asks the adapter to bind execution to a prior review; it is
    # neither a permission grant nor a required field for every caller.

    prompt: str = Field(min_length=1, max_length=MAX_PROMPT_CHARS)
    model: str | None = Field(
        default=None,
        max_length=256,
        description="Video model card; the default otherwise.",
    )
    mode: VideoMode | None = Field(
        default=None,
        description="Generation mode; derived from references when omitted.",
    )
    seconds: int | None = Field(
        default=None,
        ge=1,
        le=60,
        description="Clip length; the card's default length otherwise.",
    )
    aspect_ratio: str | None = Field(
        default=None,
        pattern=r"^[1-9]\d{0,3}:[1-9]\d{0,3}$",
        description=(
            "Canvas shape when size is omitted; both terms positive, up to four "
            "digits, so an image's pixel shape is a valid ratio. With neither "
            "size nor ratio, an attached first frame (else last frame) image "
            "sets the shape."
        ),
    )
    size: str | None = Field(
        default=None,
        pattern=r"^[1-9]\d{1,3}x[1-9]\d{1,3}$",
        description="Exact canvas WIDTHxHEIGHT; both dimensions positive.",
    )
    canvas: CanvasEdge | None = Field(
        default=None,
        description=(
            "The short edge a ratio renders at when no exact size is given: "
            "`trained`, the card's own (the default), or `draft`, a cheaper "
            "canvas for exploring a shot before rendering it at full size."
        ),
    )
    steps: int | None = Field(default=None, ge=1, le=100)
    seed: int | None = Field(default=None, ge=0, le=2**32 - 1)
    lora: str | None = Field(
        default=None,
        max_length=128,
        description=(
            "Named card adapter; omitted selects the fastest adapter for the mode."
        ),
    )
    lora_strength: float | None = Field(default=None, ge=0.0, le=2.0)
    sampler: str | None = Field(
        default=None,
        min_length=1,
        max_length=64,
        pattern=r"^[a-z0-9_]+$",
        description=(
            "Sampler from the card's engine list; omitted keeps the engine default."
        ),
    )
    scheduler: str | None = Field(
        default=None,
        min_length=1,
        max_length=64,
        pattern=r"^[a-z0-9_]+$",
        description=(
            "Sigma schedule from the card's engine list; omitted keeps the "
            "engine default."
        ),
    )
    video_shift: float | None = Field(
        default=None,
        ge=SHIFT_BOUNDS[0],
        le=SHIFT_BOUNDS[1],
        description="Video sigma shift; omitted keeps the adapter's, else the card's.",
    )
    audio_shift: float | None = Field(
        default=None,
        ge=SHIFT_BOUNDS[0],
        le=SHIFT_BOUNDS[1],
        description="Audio sigma shift; omitted keeps the adapter's, else the card's.",
    )
    reference_fidelity: ReferenceSizing | None = Field(
        default=None,
        description=(
            "How a reference render sizes its reference images; omitted keeps "
            "the engine default. Reference renders only."
        ),
    )
    control_kind: GuideKind | None = Field(
        default=None,
        description=(
            "What the render derives from the control clip: pose, depth, or "
            "edges; omitted takes the card's default guide. Needs a control clip."
        ),
    )
    control_strength: float | None = Field(
        default=None,
        ge=0.0,
        le=CONTROL_STRENGTH_MAX,
        description=(
            "How hard the ControlNet steers, by the guide or the mask; omitted "
            "takes the card's. Needs a control clip or a mask."
        ),
    )
    control_start: float | None = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description=(
            "Fraction of the schedule at which the ControlNet starts; omitted is 0."
        ),
    )
    control_end: float | None = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Fraction of the schedule at which it stops; omitted is 1.",
    )
    audio: bool = True
    references: tuple[Reference, ...] = Field(default=(), max_length=MAX_REFERENCES)
    plan_digest: Digest | None = Field(
        default=None,
        description=(
            "Digest of the plan the caller reviewed; a start whose resolved plan "
            "differs is refused instead of rendering something else."
        ),
    )
    batch: str | None = Field(
        default=None,
        max_length=64,
        pattern=r"^[a-zA-Z0-9._-]+$",
        description=(
            "Groups renders started together, such as a seed sweep. It has no "
            "effect on the render, is not sent to the engine, and is not part "
            "of the plan or its digest; the Studio shows a batch as one group."
        ),
    )

    @model_validator(mode="after")
    def keyframes_are_single(self) -> Self:
        """Allow one first frame and one last frame; references repeat."""
        roles = [reference.role for reference in self.references]
        if roles.count("first_frame") > 1 or roles.count("last_frame") > 1:
            raise ValueError("at most one first frame and one last frame")
        times = [r.at_seconds for r in self.references if r.role == "keyframe"]
        if len(times) > MAX_KEYFRAMES:
            raise ValueError(f"at most {MAX_KEYFRAMES} timed keyframes")
        if len(set(times)) != len(times):
            raise ValueError("timed keyframes must anchor distinct times")
        if self.seconds is not None and any(
            t is not None and t > self.seconds for t in times
        ):
            raise ValueError("a timed keyframe cannot lie past the end of the clip")
        return self

    @model_validator(mode="after")
    def one_canvas_rule(self) -> Self:
        """An exact size and a short-edge choice would contradict each other."""
        if self.size is not None and self.canvas is not None:
            raise ValueError("give either an exact size or a canvas edge, not both")
        return self

    @model_validator(mode="after")
    def one_of_each_steering_input(self) -> Self:
        """The ControlNet's inputs as the engine reads them.

        One control clip, one mask and one source clip at most; the source
        only behind a mask; the guide kind only beside a control clip; the
        strength and window beside either; start before end.
        """
        roles = [r.role for r in self.references]
        for role, name in (
            ("control", "control clip"),
            ("mask", "mask"),
            ("source", "source clip"),
        ):
            if roles.count(role) > 1:
                raise ValueError(f"at most one {name}")
        if "source" in roles and "mask" not in roles and self.editing is None:
            raise ValueError("a source clip is read only behind a mask")
        if self.control_kind is not None and "control" not in roles:
            raise ValueError("control_kind needs a control clip")
        settings = (self.control_strength, self.control_start, self.control_end)
        steered = "control" in roles or "mask" in roles
        if not steered and any(value is not None for value in settings):
            raise ValueError("ControlNet settings need a control clip or a mask")
        start = 0.0 if self.control_start is None else self.control_start
        end = 1.0 if self.control_end is None else self.control_end
        if start >= end:
            raise ValueError("control_start must come before control_end")
        return self


@final
class RenderPlan(WorkflowSettings):
    """The resolved render: what will be submitted and what it should cost.

    The digest binds the whole plan; a steward proposal or a UI confirmation
    approves exactly this and ``start`` refuses a request whose plan differs.
    """

    # The digest policy lives in plan_render: render values are bound, while
    # descriptive provenance/warnings/estimates are excluded. The adapter checks
    # a mismatch when the request supplies plan_digest. The schema description
    # above is retained as contract metadata; it is not mandatory caller
    # authentication or a signature over every field.

    plan_digest: Digest
    model: str
    family: str = Field(default="minimax-h3", max_length=64)
    display_name: str = Field(
        description="Model name to show; the license requires it."
    )
    mode: VideoMode
    seconds: int
    frames: int
    fps: int
    width: int
    height: int
    canvas_from: Literal["size", "aspect_ratio", "keyframe", "card"] = Field(
        default="card",
        description=(
            "What decided the canvas: the request's size, its aspect ratio, "
            "the attached keyframe's shape, or the card's default. Descriptive; "
            "outside the digest."
        ),
    )
    canvas_edge: CanvasEdge | None = Field(
        default=None,
        description=(
            "The short edge a ratio was rendered at, the card's trained edge or "
            "the studio's draft edge; none when the request gave an exact size. "
            "Descriptive; the canvas itself binds the digest."
        ),
    )
    steps: int
    sampling_stage_steps: tuple[int, ...] = Field(
        default=(),
        max_length=4,
        description="Published stage intervals, separate from the base-step input.",
    )
    adapter: str | None
    adapter_strength: float | None = Field(
        default=None,
        description="Effective adapter strength: the request's, else the card default.",
    )
    seed: int | None = Field(
        description=(
            "Seed the render uses; chosen by the studio when the request left "
            "it blank. A start sends it back with the digest."
        ),
    )
    sampler: str | None = Field(
        default="res_multistep", max_length=64, description="Sampler the render uses."
    )
    scheduler: str | None = Field(
        default="simple", max_length=64, description="Sigma schedule the render uses."
    )
    video_shift: float | None = Field(
        default=None,
        description=(
            "Video sigma shift the render uses; none keeps the model's built-in value."
        ),
    )
    audio_shift: float | None = Field(
        default=None,
        description=(
            "Audio sigma shift the render uses; none keeps the model's built-in value."
        ),
    )
    video_shift_from: ShiftSource = Field(
        default="model",
        description="Where the video shift came from. Descriptive; outside the digest.",
    )
    audio_shift_from: ShiftSource = Field(
        default="model",
        description="Where the audio shift came from. Descriptive; outside the digest.",
    )
    reference_fidelity: ReferenceSizing | None = Field(
        default=None,
        description="Reference sizing of a reference render; none for other modes.",
    )
    control_kind: GuideKind | None = Field(
        default=None,
        description="The guide derived from the control clip; none without one.",
    )
    control_strength: float | None = Field(
        default=None,
        ge=0.0,
        le=CONTROL_STRENGTH_MAX,
        description="ControlNet strength the shot sets; none takes the card's.",
    )
    control_start: float | None = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description=(
            "Where the ControlNet starts steering; none without a control clip "
            "or a mask."
        ),
    )
    control_end: float | None = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Where it stops steering; none without a control clip or a mask.",
    )
    audio: bool
    lane: str | None = Field(
        default=None, description="Compute backend tag of the render host, when placed."
    )
    render_host: str | None = Field(
        default=None,
        description="Friendly name of the node holding the model, when placed.",
    )
    estimated_seconds: int | None = Field(
        default=None,
        ge=0,
        description=(
            "Wall clock learned from the host's own renders of this card; none "
            "before its first. Descriptive; outside the digest."
        ),
    )
    estimate_basis: str | None = Field(
        default=None,
        max_length=128,
        description="What the estimate rests on, for the operator. Outside the digest.",
    )
    license_notice: str | None = Field(default=None, max_length=2048)
    warnings: tuple[str, ...] = Field(default=(), max_length=8)


@final
class RenderResult(Contract):
    """Where a finished clip lives; paths are inside the studio's own root."""

    # Keep the SDK result small: these are verified artifact facts, not inline
    # media bytes. server.py serves the bytes. The backend job ID differs from
    # the SDK operation ID and names the files collected by render.py; do not
    # derive arbitrary filesystem paths from caller-supplied identifiers.

    job_id: str = Field(max_length=128)
    video_path: str = Field(max_length=512)
    thumbnail_path: str | None = Field(default=None, max_length=512)
    sha256: Digest
    size_bytes: int = Field(ge=0)
    width: int = Field(ge=1)
    height: int = Field(ge=1)
    frame_count: int = Field(ge=1)
    fps: float = Field(gt=0)
    seconds: float = Field(gt=0)
    audio_sample_rate: int | None = None
    audio_channels: int | None = None
    steps: int | None = None
    seconds_per_step: float | None = None
    total_generation_time: float | None = None


@final
class RefineRequest(Contract):
    """An operator's intent to rewrite into the model's prompt structure.

    The references are the same library assets a render attaches; their
    roles and kinds decide which guide applies and how each asset is
    labelled in the rewritten prompt.
    """

    prompt: str = Field(min_length=1, max_length=MAX_PROMPT_CHARS)
    mode: VideoMode | None = Field(
        default=None,
        description="Generation mode; derived from references when omitted.",
    )
    seconds: int | None = Field(
        default=None,
        ge=1,
        le=60,
        description="Intended clip length; keyframe alignment marks need it.",
    )
    model: str | None = Field(
        default=None,
        max_length=256,
        description=(
            "Chat model card to rewrite with; the configured or first ready one "
            "otherwise."
        ),
    )
    references: tuple[Reference, ...] = Field(default=(), max_length=MAX_REFERENCES)
    plan_digest: Digest | None = Field(
        default=None,
        description=(
            "Digest of the plan the caller reviewed; a start whose resolved "
            "model, guide, or labels differ is refused instead of rewriting "
            "through something else."
        ),
    )

    @model_validator(mode="after")
    def keyframes_are_single(self) -> Self:
        """Allow one first frame and one last frame; references repeat."""
        roles = [reference.role for reference in self.references]
        if roles.count("first_frame") > 1 or roles.count("last_frame") > 1:
            raise ValueError("at most one first frame and one last frame")
        times = [r.at_seconds for r in self.references if r.role == "keyframe"]
        if len(times) > MAX_KEYFRAMES:
            raise ValueError(f"at most {MAX_KEYFRAMES} timed keyframes")
        if len(set(times)) != len(times):
            raise ValueError("timed keyframes must anchor distinct times")
        if self.seconds is not None and any(
            t is not None and t > self.seconds for t in times
        ):
            raise ValueError("a timed keyframe cannot lie past the end of the clip")
        return self


@final
class ReferenceLabel(Contract):
    """How one attached asset is named inside the rewritten prompt."""

    asset_sha256: Digest
    role: ReferenceRole
    kind: AssetKind
    label: str = Field(
        max_length=32, description="The guide's label, such as Picture 1."
    )
    at_seconds: float | None = Field(
        default=None, description="Time a timed keyframe anchors, in seconds."
    )


@final
class RefineResult(Contract):
    """The rewritten prompt and what produced it."""

    prompt: str = Field(
        min_length=1,
        max_length=MAX_REFINED_CHARS,
        description=(
            "The rewritten prompt, cut when the whole result would not fit the "
            "operation journal's bound; the file at prompt_path holds it whole."
        ),
    )
    prompt_path: str = Field(
        max_length=512, description="File inside the studio root with the whole prompt."
    )
    truncated: bool = Field(
        default=False, description="Whether prompt is cut; the file is not."
    )
    guide: GuideName = Field(description="Which MiniMax guide the rewrite followed.")
    guide_sha256: Digest = Field(description="Pinned digest of that guide's text.")
    model: str = Field(max_length=256, description="Chat model card that rewrote it.")
    mode: VideoMode
    labels: tuple[ReferenceLabel, ...] = Field(default=(), max_length=MAX_REFERENCES)
    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    elapsed_seconds: float = Field(ge=0)
    warnings: tuple[str, ...] = Field(default=(), max_length=8)


@final
class AssetsCall(Contract):
    """One verb of the asset library.

    ``list``; ``import`` a host file; ``take`` a finished take's clip into the
    library, so it can guide another render; ``label``; ``remove``.
    """

    op: AssetsVerb
    path: str | None = Field(
        default=None,
        min_length=1,
        max_length=4096,
        description="Absolute path of a media file on this host to import.",
    )
    operation_id: str | None = Field(
        default=None,
        min_length=1,
        max_length=128,
        description="The finished take whose clip to add to the library.",
    )
    asset_sha256: Digest | None = None
    label: str | None = Field(
        default=None,
        max_length=64,
        description="Operator label; empty clears it.",
    )

    @model_validator(mode="after")
    def verb_shape(self) -> Self:
        """Require exactly the fields each verb needs."""
        if self.op == "import" and self.path is None:
            raise ValueError("import requires path")
        if self.op == "take" and self.operation_id is None:
            raise ValueError("take requires operation_id")
        if self.op in ("label", "remove") and self.asset_sha256 is None:
            raise ValueError(f"{self.op} requires asset_sha256")
        if self.op == "label" and self.label is None:
            raise ValueError("label requires label")
        return self


@final
class AssetRecord(Contract):
    """One library asset, addressed by its content digest."""

    sha256: Digest
    kind: AssetKind
    media_type: str = Field(max_length=64)
    size_bytes: int = Field(ge=0)
    width: int | None = Field(
        default=None, ge=1, description="Image or clip width as shown, pixels."
    )
    height: int | None = Field(
        default=None, ge=1, description="Image or clip height as shown, pixels."
    )
    fps: float | None = Field(
        default=None,
        gt=0,
        le=1000,
        description="A clip's frame rate, from its container's frame durations.",
    )
    frame_count: int | None = Field(
        default=None, ge=1, description="A clip's frame count, from its container."
    )
    seconds: float | None = Field(
        default=None, gt=0, description="A clip's length in seconds."
    )
    label: str | None = Field(default=None, max_length=64)
    added_at: int = Field(ge=0, description="Unix time the asset entered the library.")


@final
class AssetsReport(Contract):
    """The library after a verb: its assets, newest first, bounded."""

    assets: tuple[AssetRecord, ...] = Field(default=(), max_length=MAX_LISTED_ASSETS)
    count: int = Field(ge=0, description="Assets in the library, listed or not.")
    truncated: bool = False
    imported: Digest | None = Field(
        default=None, description="Digest of the asset an import produced."
    )


@final
class ReadinessRequest(Contract):
    """Observe the fleet, optionally including one selected card's controls."""

    model: str | None = Field(
        default=None,
        min_length=1,
        max_length=256,
        description=(
            "Video model whose controls must appear in the bounded report; "
            "does not place or download it."
        ),
    )


@final
class LaneReport(Contract):
    """One fleet node that can serve video renders."""

    node: str = Field(max_length=128)
    backends: tuple[str, ...] = Field(max_length=4)
    placed_models: tuple[str, ...] = Field(default=(), max_length=4)


@final
class QualityOption(Contract):
    """One named quality the studio offers, resolved from the default card.

    The planner takes the fewest-step adapter when a request names none, and
    an explicit step count drops the adapter entirely, so a studio with no
    adapter control renders every take at the fastest setting and has no way
    to ask for the middle. These are the settings behind one control: each
    names the adapter and step count it sets, and what it costs.
    """

    model: str = Field(max_length=256)
    """The card this setting belongs to; a reference switches the card."""
    name: Literal["draft", "standard", "best"]
    title: str = Field(max_length=32)
    """What the control reads: Draft, Standard, Best."""
    adapter: str | None = Field(default=None, max_length=128)
    """The card adapter this quality uses, or none for the full step schedule."""
    steps: int = Field(gt=0, le=1000)
    note: str = Field(max_length=64)
    """How it is reached, for the operator: `4 steps · turbo`."""
    estimated_seconds: int | None = Field(default=None, ge=0)
    """Wall clock on the default card's host at its default canvas, when known."""


@final
class AdapterOption(Contract):
    """One adapter a card offers, as the engine tier lists it."""

    name: str = Field(max_length=128)
    steps: int | None = Field(default=None, gt=0, le=1000)
    """The step count the adapter was distilled for, when the card says."""
    strength: float | None = Field(default=None, ge=0, le=100)
    """The card's default strength for the adapter, when it names one."""
    modes: tuple[str, ...] = Field(default=(), max_length=8)
    """Modes the adapter applies to; empty means every mode the card serves."""
    video_shift: float | None = Field(default=None, gt=0)
    """The video shift a render with this adapter uses when the shot sets none."""
    audio_shift: float | None = Field(default=None, gt=0)
    """The audio shift a render with this adapter uses when the shot sets none."""

    @field_validator("modes")
    @classmethod
    def short_modes(cls, modes: tuple[str, ...]) -> tuple[str, ...]:
        """A mode name is bounded as the card's own wire bound bounds it."""
        if any(len(mode) > 64 for mode in modes):
            raise ValueError("a mode name is at most 64 characters")
        return modes


MAX_TIMINGS: Final = 256
"""Finished renders remembered for learning speed; the oldest are dropped."""

MAX_SPEED_POINTS: Final = 16
"""Distinct canvases one learned speed carries; the most rendered are kept."""


@final
class Timing(Contract):
    """How long one finished render took, and what it rendered.

    The studio learns each host's speed from these rather than from figures
    measured on some other machine. Only facts the host reported are kept:
    the canvas and sampler it ran, its sampling clock, and its wall clock.
    """

    job_id: str = Field(min_length=1, max_length=128)
    """The render job; a collection repeated after a restart is remembered once."""
    host_key: str = Field(min_length=1, max_length=128)
    """The host's installation id; its name when an older host publishes none."""
    host: str = Field(max_length=128)
    """The host's name, for the operator."""
    model: str = Field(max_length=256)
    width: int = Field(gt=0, le=16384)
    height: int = Field(gt=0, le=16384)
    frames: int = Field(gt=0, le=100_000)
    steps: int = Field(gt=0, le=1000)
    passes: int = Field(gt=0, le=4000)
    """Model evaluations the sampler made over those steps."""
    sampling_seconds: float = Field(ge=0)
    """The engine's sampling clock: from the sampler starting to its last step."""
    total_seconds: float = Field(ge=0)
    """Dispatch to a finished container, as the engine measured it."""
    finished_at: int = Field(ge=0)
    execution_key: Digest | None = Field(
        default=None,
        description="Exact LTX execution fingerprint; absent on legacy H3 records.",
    )


@final
class SpeedPoint(Contract):
    """Seconds per model evaluation at one canvas volume on one host."""

    volume: int = Field(gt=0)
    """Width x height x frames of the canvas."""
    seconds_per_pass: float = Field(gt=0)
    renders: int = Field(gt=0)
    """How many renders at this volume the figure is the median of."""


@final
class HostSpeed(Contract):
    """One host's learned speed on one card, from its own finished renders.

    A render costs ``start_seconds`` once, ``seconds_per_pass`` for every
    model evaluation, and ``tail_seconds`` outside the sampler. The seconds
    per pass are known at the canvases the host has rendered and interpolated
    between them in log-log space; beyond them they scale with the canvas
    volume by ``grow_exponent`` upward and ``shrink_exponent`` downward.
    """

    host: str = Field(max_length=128)
    renders: int = Field(gt=0)
    points: tuple[SpeedPoint, ...] = Field(min_length=1, max_length=MAX_SPEED_POINTS)
    """Sorted by volume, smallest first."""
    start_seconds: float = Field(ge=0)
    """Once per render inside the sampling clock: the engine staging its weights."""
    tail_seconds: float = Field(ge=0)
    """Once per render outside it: encoding the prompt, decoding, muxing."""
    grow_exponent: float = Field(gt=0)
    shrink_exponent: float = Field(gt=0)


@final
class GuideOption(Contract):
    """One guide a card derives from a control clip, and the modes it serves."""

    kind: GuideKind
    modes: tuple[VideoMode, ...] = Field(default=(), max_length=3)


@final
class CardEngine(Contract):
    """What the engine tier edits on one card, and what each change costs.

    The Quality preset sets an adapter and a step count; the engine tier
    unfolds it so the steps, the canvas, the adapter and its strength can be
    changed one at a time, each read as a change against the preset. The
    page draws that editor from these facts and moves the estimate as the
    operator types, without a plan call per keystroke: the cost terms are
    the planner's own, so the figure the editor shows is the figure the plan
    will show.
    """

    model: str = Field(max_length=256)
    family: str = Field(default="minimax-h3", max_length=64)
    display_name: str | None = Field(default=None, max_length=256)
    license_name: str | None = Field(default=None, max_length=256)
    license_url: str | None = Field(
        default=None,
        max_length=2048,
        pattern=r"^https?://",
        description="The selected card's declared model-license page.",
    )
    license_notice: str | None = Field(default=None, max_length=2048)
    min_seconds: int | None = Field(default=None, gt=0, le=3600)
    max_seconds: int | None = Field(default=None, gt=0, le=3600)
    min_short_edge: int | None = Field(default=None, gt=0, le=16384)
    transformer_variant: Literal["distilled", "dev"] | None = None
    pipelines: tuple[Pipeline, ...] = Field(default=(), max_length=8)
    pipeline_modes: dict[Pipeline, tuple[VideoMode, ...]] = Field(default_factory=dict)
    pipeline_defaults: dict[Pipeline, WorkflowDefaults] = Field(
        default_factory=dict, max_length=8
    )
    decoders: tuple[Decoder, ...] = Field(default=(), max_length=2)
    decoder_modes: dict[Decoder, tuple[VideoMode, ...]] = Field(default_factory=dict)
    temporal_upscaling: bool = Field(
        default=False,
        description="Selected DFR assets support the optional temporal x2 pass.",
    )
    temporal_upscaling_modes: tuple[VideoMode, ...] = Field(
        default=(),
        max_length=3,
        description="DFR modes whose exact temporal upscaler is available.",
    )
    generated_keyframes: bool = False
    automatic_duration: bool = False
    automatic_duration_modes: tuple[VideoMode, ...] = Field(default=(), max_length=3)
    audio_conditioning: bool = False
    editing: tuple[Literal["retake", "extend"], ...] = Field(default=(), max_length=2)
    prompt_relay: bool = False
    motion_tracks: bool = False
    """The selected artifact and issued engine offer full-timeline paths."""
    inpainting: bool = False
    """The selected pack and issued engine offer complete-source masked editing."""
    union_control: bool = False
    """The selected artifact and issued engine offer aligned Union guidance."""
    union_guides: tuple[GuideOption, ...] = Field(default=(), max_length=3)
    """Guide processors for ordinary RGB clips; prepared guides bypass them."""
    guidance: Guidance | None = None
    sampling_stage_steps: tuple[int, ...] = Field(default=(), max_length=4)
    default_steps: int = Field(gt=0, le=1000)
    """The card's full step schedule, the steps with no adapter."""
    canvas_multiple: int = Field(gt=0, le=4096)
    """Both canvas edges must be multiples of this."""
    trained_short_edge: int = Field(gt=0, le=16384)
    """The short edge the card was trained at, the default canvas's."""
    draft_short_edge: int = Field(gt=0, le=16384)
    """The short edge of a draft canvas: cheaper, for exploring a shot."""
    max_pixels: int | None = Field(default=None, gt=0, le=16384 * 16384)
    """The card's pixel budget per frame, when it declares one."""
    adapters: tuple[AdapterOption, ...] = Field(default=(), max_length=16)
    default_seconds: int = Field(gt=0, le=3600)
    """The clip length a shot renders when it names none: the card's shortest,
    or five seconds within the range on an LTX-2.5 card."""
    fps: int = Field(gt=0, le=240)
    frame_grid_multiple: int = Field(default=1, gt=0, le=1024)
    frame_grid_offset: int = Field(default=0, ge=0, le=1024)
    """A clip's frame count snaps up to ``k * multiple + offset``, as a plan's does."""
    speed: HostSpeed | None = None
    """What the card's host has learned from its own renders of it.

    None until the host has finished one, and for a card placed nowhere: the
    editor then shows no estimate rather than a figure from another machine.
    """
    samplers: tuple[str, ...] = Field(default=(), max_length=64)
    """Every sampler the card's engine accepts; empty from a host that does not say."""
    sampler_passes: tuple[tuple[int, int] | None, ...] = Field(
        default=(), max_length=64
    )
    """For each of ``samplers``, in order: model evaluations per step, and how
    many fewer its last steps take. ``steps`` cost
    ``max(steps, per_step * steps - saved)`` evaluations; none where the
    studio does not know the sampler, which leaves it unpriced."""
    default_sampler: str | None = Field(default=None, max_length=64)
    """The sampler a render uses when the shot names none."""
    schedulers: tuple[str, ...] = Field(default=(), max_length=32)
    """Every sigma schedule the card's engine accepts."""
    default_scheduler: str | None = Field(default=None, max_length=64)
    """The schedule a render uses when the shot names none."""
    video_shift: float | None = Field(default=None, gt=0)
    """The card's trained video shift; none keeps the model's built-in value."""
    audio_shift: float | None = Field(default=None, gt=0)
    """The card's trained audio shift; none keeps the model's built-in value."""
    shift_bounds: tuple[float, float] = SHIFT_BOUNDS
    """The range either shift accepts."""
    reference_fidelities: tuple[ReferenceSizing, ...] = Field(default=(), max_length=4)
    """Reference sizings the card accepts; empty unless it renders from references."""
    default_reference_fidelity: ReferenceSizing | None = None
    """The reference sizing a reference render uses when the shot names none."""
    guides: tuple[GuideOption, ...] = Field(default=(), max_length=3)
    """Guides the card derives from a control clip; empty without a ControlNet."""
    default_guide: GuideKind | None = None
    """The guide a control clip gives when the shot names none."""
    control_strength_bounds: tuple[float, float] = (0.0, CONTROL_STRENGTH_MAX)
    """The range a guide's strength accepts."""
    default_control_strength: float | None = None
    """A guide's strength when the shot sets none; none without a ControlNet."""
    default_control_window: tuple[float, float] = (0.0, 1.0)
    """Where a guide starts and stops steering when the shot sets neither."""

    @model_validator(mode="after")
    def passes_follow_samplers(self) -> Self:
        """Pass counts are read by position, so there is one per sampler."""
        if len(self.sampler_passes) != len(self.samplers):
            raise ValueError("sampler_passes must give one entry per sampler")
        return self


MARKS_REPORTED: Final = 160
"""Take marks carried in one report, for each of kept and deleted.

Every take verb answers with both sets in one reply, and a reply is bounded at
65,000 bytes on the wire, so the two sets have to fit inside that together. An
operation id is bounded at 128 characters, which puts a full report at
2 x 160 x 131 bytes of identifiers, comfortably inside the frame with its
envelope. Beyond this the descriptor would refuse its own calls, including the
ones that shrink the sets. The journal retains 256 takes, so a mark set at
this bound already covers most of what a listing can show.
"""


PRUNED_TRACKED: Final = 256
"""Render jobs whose clips were pruned, remembered at most: the journal's
retention, so every take a listing can show keeps its mark."""
TAKES_REPORT_ID_BYTES: Final = 60_000
"""Identifier bytes one take report carries across its three sets.

Kept and deleted marks are bounded so that they alone fit (``MARKS_REPORTED``);
pruned marks fill what they leave, newest first, so a reply still fits its
frame however long the identifiers are. Core issues job ids as UUIDs, so in
practice every pruned mark the journal can show is carried."""


@final
class TakesCall(Contract):
    """Housekeeping on one finished take.

    The render journal prunes itself past its keep count, so a take an
    operator values can be evicted while one they do not want lingers.
    `keep` protects a take from that pruning, `forget` releases it again,
    and `delete` removes the clip, its thumbnail and its row now.
    """

    op: TakesVerb
    operation_id: str | None = Field(default=None, min_length=1, max_length=128)

    @model_validator(mode="after")
    def verb_shape(self) -> Self:
        """Every verb but `list` names the take it acts on."""
        if self.op != "list" and self.operation_id is None:
            raise ValueError(f"{self.op} requires operation_id")
        return self


@final
class TakesReport(Contract):
    """The operator's marks as they stand, after any housekeeping call.

    Every verb answers with the whole set rather than one take's state, so a
    page that has just loaded knows what was kept and what was deleted in an
    earlier session without asking again.
    """

    kept: tuple[str, ...] = Field(default=(), max_length=MARKS_REPORTED)
    """Operations protected from the journal's pruning."""
    deleted: tuple[str, ...] = Field(default=(), max_length=MARKS_REPORTED)
    """Operations whose clip and thumbnail were removed."""
    pruned: tuple[str, ...] = Field(default=(), max_length=PRUNED_TRACKED)
    """Render jobs whose clips were removed to make room for newer ones,
    newest first, within the report's identifier budget."""


@final
class ReadinessReport(Contract):
    """Fleet readiness for rendering, observed through the host Skulk API."""

    ready: bool
    api_reachable: bool
    video_models: tuple[str, ...] = Field(
        default=(), max_length=32, description="Video cards the catalog lists."
    )
    unreadable_models: tuple[str, ...] = Field(
        default=(),
        max_length=8,
        description=(
            "Video cards the catalog lists that this release cannot read, so "
            "it offers them nowhere; a newer Studio may."
        ),
    )
    lanes: tuple[LaneReport, ...] = Field(default=(), max_length=16)
    default_model: str | None = None
    default_host: str | None = Field(
        default=None,
        max_length=128,
        description=(
            "Friendly name of the node holding the default card on a video "
            "engine, computed from the whole placement set; the lane's placed "
            "list is bounded and may not show it."
        ),
    )
    busy: bool = Field(
        default=False,
        description=(
            "The default model's host is rendering; a new render queues "
            "behind it rather than being refused."
        ),
    )
    clip_seconds: tuple[int, int] | None = Field(
        default=None,
        description=(
            "The default card's shortest and longest clip in seconds; a blank "
            "length renders the card's default_seconds."
        ),
    )
    qualities: tuple[QualityOption, ...] = Field(
        default=(),
        max_length=16,
        description=(
            "Named quality settings per placed card, cheapest first within "
            "each. A shot's card is the plan's, which a reference can change."
        ),
    )
    engines: tuple[CardEngine, ...] = Field(
        default=(),
        max_length=8,
        description=(
            "Family-specific facts per video card: workflows, canvas rules, "
            "adapters, license and available engine controls."
        ),
    )
    reasons: tuple[str, ...] = Field(default=(), max_length=8)


def build_descriptors() -> tuple[Descriptor, ...]:
    """Generate six action contracts from application models and SDK envelopes.

    ``operation_descriptor`` wraps render/refine input and result schemas in
    the same six-verb operation interface. The other actions return their
    application contracts directly. Every descriptor uses the SDK's default
    unary I/O mode here; protocol 4 support alone does not add streaming.
    """
    plan = Descriptor(
        id=PLAN_ID,
        version=DESCRIPTOR_VERSION,
        title="Plan a video render (MiniMax H3 / LTX-2.5)",
        description=(
            "Resolve a render request against the placed video card: mode, "
            "adapter and step schedule, canvas, frame count, and an estimate. "
            "Read-only; returns the plan digest that a start must match."
        ),
        input_schema=json_schema_of(RenderRequest),
        output_schema=json_schema_of(RenderPlan),
    )
    render = operation_descriptor(
        id=RENDER_ID,
        version=DESCRIPTOR_VERSION,
        title="Render a video clip (MiniMax H3 / LTX-2.5)",
        description=(
            "Durable render through the host video job API: start reserves the "
            "operation and submits once, status mirrors the job, cancel stops "
            "it, and the finished clip is kept on this host."
        ),
        input_schema=json_schema_of(RenderRequest),
        result_schema=json_schema_of(RenderResult),
    )
    readiness = Descriptor(
        id=READINESS_ID,
        version=DESCRIPTOR_VERSION,
        title="Video rendering readiness",
        description=(
            "Whether the fleet can render: the API answers, a video card is in "
            "the catalog, and a node with a video engine holds it. Read-only."
        ),
        input_schema=json_schema_of(ReadinessRequest),
        output_schema=json_schema_of(ReadinessReport),
    )
    refine = operation_descriptor(
        id=REFINE_ID,
        version=DESCRIPTOR_VERSION,
        title=f"Refine a {MODEL_DISPLAY_NAME} prompt",
        description=(
            "Durable rewrite of an operator's intent into the model's prompt "
            "structure, following MiniMax's published guides through a chat "
            "model the fleet holds; attached assets are labelled the way the "
            "guides expect. Local only: nothing leaves the fleet."
        ),
        input_schema=json_schema_of(RefineRequest),
        result_schema=json_schema_of(RefineResult),
    )
    assets = Descriptor(
        id=ASSETS_ID,
        version=DESCRIPTOR_VERSION,
        title="Reference asset library",
        description=(
            "The studio's reference files, addressed by SHA-256: list them, "
            "import a media file from this host, label one, or remove one. "
            "Renders and refinements attach assets by digest."
        ),
        input_schema=json_schema_of(AssetsCall),
        output_schema=json_schema_of(AssetsReport),
    )
    takes = Descriptor(
        id=TAKES_ID,
        version=DESCRIPTOR_VERSION,
        title="Keep or remove a take",
        description=(
            "The operator's marks on finished takes: list them, keep one from "
            "the journal's pruning, release it again, or delete its clip and "
            "thumbnail. Every verb answers with the marks as they stand."
        ),
        input_schema=json_schema_of(TakesCall),
        output_schema=json_schema_of(TakesReport),
    )
    return (plan, render, readiness, refine, assets, takes)


def build_manifest(*, executable: str, executable_sha256: str) -> Manifest:
    """Generate the immutable owner/publisher contract for given artifact bytes.

    A manifest describes the child; it does not start or install it. The
    publisher supplies the actual executable path/digest and validates this
    generated contract before signing. SDK defaults supply the protocol/core
    compatibility at the pinned version; Studio supplies its effect policy,
    operation ceilings, configuration and operator link surfaces.
    """
    render, refine = build_descriptors()[1], build_descriptors()[3]
    return Manifest(
        bundle_id=BUNDLE_ID,
        bundle_version=BUNDLE_VERSION,
        # This candidate is qualified with the coordinated SDK1 host. Keep
        # older issued releases available for hosts below that version.
        skulk_requires=">=2.0.3,<3",
        executable=executable,
        executable_sha256=executable_sha256,
        arguments=(),
        descriptors=build_descriptors(),
        # Governed admission applies to owner-mediated calls at bundle scope,
        # including short actions in this bundle. It is not a per-verb grant.
        # Studio's HTTP page has a separate trusted-operator admission path.
        effect="governed",
        title=TITLE,
        surfaces=(
            Surface(
                surface_id=STUDIO_SURFACE,
                title=f"{TITLE} ({MODEL_DISPLAY_NAME})",
                kind="link",
            ),
            Surface(
                surface_id=COMFY_SURFACE,
                title="ComfyUI on the render host",
                kind="link",
            ),
        ),
        operations=OperationBounds(
            max_queued=8,
            max_runtime_seconds=86400,
            stale_after_seconds=120,
            retain=256,
            log_bytes=1 << 20,
        ),
        steward=(
            StewardExposure(
                qualified_id=render.qualified_id,
                behavior="operation",
                risk="effect",
                provider_selection=None,
                summary=(
                    f"Render a {MODEL_DISPLAY_NAME} clip on the fleet; occupies the "
                    "render host for minutes, so it needs an approval."
                ),
            ),
            StewardExposure(
                qualified_id=refine.qualified_id,
                behavior="operation",
                # An operation exposure is an effect by the manifest's rule:
                # the rewrite occupies a chat model the fleet holds, briefly.
                risk="effect",
                provider_selection=None,
                summary=(
                    f"Rewrite an intent into a {MODEL_DISPLAY_NAME} prompt through a "
                    "chat model the fleet holds; occupies that model for a minute, "
                    "nothing leaves the fleet."
                ),
            ),
        ),
        configuration_schema=StudioSettings.model_json_schema(),
        preflight_profile="local",
        bounds=Bounds(call_seconds=20.0),
    )


def json_schema_of(contract: type[Contract]) -> dict[str, JsonValue]:
    """JSON Schema of one contract, whole: titles and every description.

    The descriptors carry it and the schema export commits it, so what a
    caller reads from the host is what ``schemas/`` records. The manifest
    has its own bound, which the publisher measures with the owner's
    describe reply at build.
    """
    return contract.model_json_schema()
