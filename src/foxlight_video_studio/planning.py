"""Pure render planning against the card's declared contract and the fleet.

The planner never talks to the network: it takes the catalog and fleet facts
the API client fetched and resolves a request into exactly what will be
submitted, so a plan can be reviewed (and its digest approved) before any
render starts. Every rule here mirrors the validation the Skulk video route
applies, so a plan that resolves here is a request the route accepts.

The SDK does not know H3 modes, adapters, frame grids or engine settings;
those are this capability's domain. ``Studio.plan`` supplies the external
facts and any chosen seed; ``SkulkRenderAdapter._prepare`` calls the same
pure planner again before submission. Keeping that computation separate
from HTTP and disk makes it testable without a model or GPU.

The digest binds resolved render values, prompt text and reference identities.
Changing descriptive provenance or learned timing must not invalidate an
otherwise identical render. When a start supplies a digest, the adapter
checks it; a digest is not an authorization grant, and starts without one
are accepted by this application's contract. Do not copy H3 defaults or
this optional-review policy into another capability without deciding them
for that backend.
"""

import hashlib
import json
import math
from collections.abc import Callable, Collection, Sequence
from typing import Final

from pydantic import JsonValue

from .contracts import (
    CONTROL_STRENGTH_MAX,
    MAX_PROMPT_CHARS,
    MODEL_DISPLAY_NAME,
    SHIFT_BOUNDS,
    STEERING_ROLES,
    AdapterOption,
    CardEngine,
    GuideKind,
    GuideOption,
    HostSpeed,
    QualityOption,
    ReferenceSizing,
    RefineRequest,
    RenderPlan,
    RenderRequest,
    ShiftSource,
    Timing,
    VideoMode,
)
from .motion_geometry import resolve_motion_canvas, validate_motion_geometry
from .refusals import (
    DECODER_WORDS,
    FEATURE_WORDS,
    WORKFLOW_WORDS,
    listed,
    mode_word,
)
from .skulk_api import FleetNode, PlacedModel, VideoModel
from .sources import MediaFacts, reference_limit_refusal, source_refusal
from .speed import (
    SAMPLER_PASSES,
    canvas_volume,
    estimate_basis,
    estimate_exact,
    estimate_seconds,
    exact_timing_key,
    learn,
    model_passes,
)
from .workflows import (
    ExecutionFeature,
    WorkflowDefaults,
    WorkflowSettings,
    engine_feature_key,
    known_decoder,
    known_pipeline,
    legacy_native_features,
)

MINIMAX_H3_MARKER: Final = "minimax-h3"
"""Cards whose id carries this (case-insensitively) are MiniMax H3 cards."""

DRAFT_SHORT_EDGE: Final = 480
"""The short edge of a draft canvas. The qualification plan explores at
864x480 (0.41 MP), about 30% cheaper per step than the trained 1344x768, and
confirms its winners at the trained canvas; a draft in the studio is the same
trade offered to the operator."""
RATIO_TOLERANCE: Final = 0.05
"""How far a fitted canvas may drift from the requested ratio before the
plan says so."""


class PlanError(ValueError):
    """The request cannot be rendered as asked; the message is operator-safe."""


def is_h3(model: VideoModel) -> bool:
    """Whether the card is a MiniMax H3 card by its id."""
    return model.family == "minimax-h3" or (
        not model.family and MINIMAX_H3_MARKER in model.id.lower()
    )


def is_ltx(model: VideoModel) -> bool:
    """Whether the card explicitly selects the LTX-2.5 family."""
    return model.family == "ltx-2.5"


LTX_BLANK_SECONDS: Final = 5
"""The length an LTX-2.5 shot that names none renders, within the card's range.

LTX cards declare a one-second minimum and no default, and a first take one
second long reads as broken; five seconds is the length the family's own
examples use. H3 keeps its card minimum, which is already a full shot.
"""


def blank_seconds(model: VideoModel) -> int:
    """The clip length a request that leaves it blank renders on this card."""
    video = model.video
    if is_ltx(model):
        return max(video.min_seconds, min(LTX_BLANK_SECONDS, video.max_seconds))
    return video.min_seconds


MODE_MISMATCH: Final[dict[tuple[VideoMode, VideoMode], str]] = {
    ("fl2va", "t2va"): (
        "Frames mode needs a start frame, an end frame or a keyframe. "
        "Attach one, or choose Auto."
    ),
    ("ref2va", "t2va"): (
        "References mode needs a reference. Attach one, or choose Auto."
    ),
    ("t2va", "fl2va"): (
        "Text mode takes no frames. Remove the picture, or choose Auto."
    ),
    ("ref2va", "fl2va"): (
        "References mode needs a reference, not only frames. "
        "Attach one, or choose Auto."
    ),
    ("t2va", "ref2va"): (
        "This shot has a reference or a source, which only References mode "
        "takes. Choose References or Auto."
    ),
    ("fl2va", "ref2va"): (
        "This shot has a reference or a source, which only References mode "
        "takes. Choose References or Auto."
    ),
}
"""What to change when a chosen mode contradicts the attachments.

Keyed by (chosen mode, mode the attachments imply).
"""


def derive_mode(request: RenderRequest | RefineRequest) -> VideoMode:
    """The request's mode: explicit, or read from its references."""
    if request.mode is not None:
        return request.mode
    if isinstance(request, RenderRequest) and (
        request.audio_conditioning is not None
        or request.editing is not None
        or request.inpainting is not None
    ):
        return "ref2va"
    # The ControlNet's inputs steer structure or regenerate a region; none
    # of them decides the mode, as the engine reads them.
    roles = {reference.role for reference in request.references} - STEERING_ROLES
    if "reference" in roles:
        return "ref2va"
    if roles:
        return "fl2va"
    return "t2va"


def choose_model(
    request: RenderRequest,
    models: list[VideoModel],
    nodes: list[FleetNode],
    placed: list[PlacedModel],
    default_model: str | None,
    mode: VideoMode,
    unreadable: Collection[str] = (),
) -> VideoModel:
    """The card to render on.

    The request's, else the configured default, else the first MiniMax H3
    card serving the mode that a video lane holds ready, else the first
    that serves the mode at all. ``unreadable`` names cards the catalog
    lists that this release could not read.
    """
    wanted = request.model or default_model
    # A card this read could parse wins over a report from another read, so
    # overlapping catalog reads cannot refuse a card that is here.
    if (
        wanted is not None
        and wanted in unreadable
        and all(model.id != wanted for model in models)
    ):
        raise PlanError(
            "This Studio cannot read that card; update the Studio from Plugins, "
            "or choose another card in the model menu"
        )
    if wanted is not None:
        for model in models:
            if model.id == wanted:
                if mode not in model.video.modes:
                    raise PlanError(
                        f"The chosen card does not render {mode_word(mode)} shots. "
                        "Choose another card in the model menu, or change the "
                        "shot's inputs"
                    )
                return model
        raise PlanError("the requested video model is not in the catalog")
    candidates = [
        m for m in models if (is_h3(m) or is_ltx(m)) and mode in m.video.modes
    ]
    for model in candidates:
        if render_host(model, nodes, placed)[0] is not None:
            return model
    if candidates:
        return candidates[0]
    raise PlanError(f"No video card in the catalog renders {mode_word(mode)} shots")


def default_h3_model(
    models: list[VideoModel], nodes: list[FleetNode], placed: list[PlacedModel]
) -> str | None:
    """The implicit default: a ready supported video card, else the first card."""
    cards = [m for m in models if is_h3(m) or is_ltx(m)]
    for model in cards:
        if render_host(model, nodes, placed)[0] is not None:
            return model.id
    return cards[0].id if cards else None


def choose_adapter(
    request: RenderRequest,
    model: VideoModel,
    mode: VideoMode,
    catalog: Sequence[VideoModel] = (),
) -> tuple[str | None, int, float | None, str | None]:
    """The adapter, its step count, its effective strength, and a warning.

    The strength is the request's when given, else the card's default for
    that adapter, so it is part of the reviewed plan rather than a value the
    backend fills in later.

    An adapter the request names that another card of the catalog offers,
    but this card does not for this mode, is one carried over from an
    earlier shot: attaching a reference moves a shot from the keyframe card
    to the reference card, whose adapters differ. The plan drops it, along
    with the step count and the strength that came with it (a strength
    belongs to the adapter it was set for), chooses as it would for a bare
    request, and says so in the warning. A name no card offers at all is a
    refusal, as before.
    """
    adapters = [a for a in model.video.adapters if not a.modes or mode in a.modes]
    lora, steps = request.lora, request.steps
    requested_strength = request.lora_strength
    warning: str | None = None
    if lora is not None and all(a.name != lora for a in adapters):
        offered = {
            adapter.name
            for card in (*catalog, model)
            for adapter in card.video.adapters
        }
        if lora not in offered:
            raise PlanError("the requested adapter is not on the card for this mode")
        lora, steps, requested_strength = None, None, None
        warning = f"{request.lora} is not offered for {mode} on {model.id}"
    if lora is not None:
        match = next(a for a in adapters if a.name == lora)
        strength = (
            requested_strength if requested_strength is not None else match.strength
        )
        return (
            match.name,
            steps or match.steps or model.video.default_steps,
            strength,
            None,
        )
    if steps is not None:
        # An explicit step count without an adapter is a full-quality render.
        return None, steps, None, None
    fastest = min(
        (a for a in adapters if a.steps), key=lambda a: a.steps or 0, default=None
    )
    if fastest is None:
        chosen_steps = model.video.default_steps
        if warning is not None:
            warning += f"; rendering with no adapter at {chosen_steps} steps instead"
        return None, chosen_steps, None, warning
    strength = (
        requested_strength if requested_strength is not None else fastest.strength
    )
    chosen_steps = fastest.steps or model.video.default_steps
    if warning is not None:
        warning += f"; rendering with {fastest.name} ({chosen_steps} steps) instead"
    return fastest.name, chosen_steps, strength, warning


def _parse_ratio(ratio: str) -> tuple[int, int]:
    width, height = (int(part) for part in ratio.split(":"))
    if width <= 0 or height <= 0:
        raise PlanError("aspect ratio terms must be positive")
    return width, height


def complete_from_keyframe(
    request: RenderRequest, dimensions: Callable[[str], tuple[int, int] | None]
) -> RenderRequest:
    """Fill a blank canvas shape from the attached keyframe's pixel shape.

    With neither ``size`` nor ``aspect_ratio``, the first frame decides and
    the last frame stands in without a first; a plain reference conditions
    content, not framing, and never sets the canvas. ``dimensions`` reads the
    library; an image it cannot size leaves the request as it was, so the
    canvas falls back to the card default. Pure given the lookup, so the
    plan a caller reviews and the plan a start recomputes agree.
    """
    if (
        request.motion_tracks is not None
        or request.pipeline in ("motion_tracks", "inpaint")
        or request.inpainting is not None
    ):
        return request
    if request.size is not None or request.aspect_ratio is not None:
        return request
    ordered = sorted(
        (
            r
            for r in request.references
            if r.role in ("first_frame", "last_frame", "keyframe")
        ),
        key=lambda r: (
            {"first_frame": 0, "last_frame": 1, "keyframe": 2}[r.role],
            r.at_seconds or 0.0,
        ),
    )
    for reference in ordered:
        shape = dimensions(reference.asset_sha256)
        if shape is None:
            return request
        return request.model_copy(update={"aspect_ratio": f"{shape[0]}:{shape[1]}"})
    return request


def draft_short_edge(trained: int, multiple: int) -> int:
    """The draft edge on the card's multiple, never above its trained edge.

    A card trained below the studio's draft edge has no cheaper canvas to
    offer, so its draft is its trained canvas.
    """
    return min(trained, max(multiple, DRAFT_SHORT_EDGE // multiple * multiple))


def choose_canvas(
    request: RenderRequest, model: VideoModel, *, workflow_grid: int | None = None
) -> tuple[int, int]:
    """Resolve an explicit or fitted canvas on the card and workflow grids."""
    video = model.video
    multiple = math.lcm(video.canvas_multiple, workflow_grid or 1)
    if request.size is not None:
        width, height = (int(part) for part in request.size.split("x"))
        if width % multiple or height % multiple:
            raise PlanError(f"canvas must be a multiple of {multiple}")
        if (
            video.min_short_edge is not None
            and min(width, height) < video.min_short_edge
        ):
            raise PlanError(f"canvas edges must be at least {video.min_short_edge}")
        if video.max_pixels is not None and width * height > video.max_pixels:
            raise PlanError("canvas exceeds the card's pixel budget")
        return width, height
    short_edge = video.default_short_edge or 768
    if request.canvas == "draft":
        short_edge = draft_short_edge(short_edge, multiple)
    ratio_width, ratio_height = _parse_ratio(request.aspect_ratio or "1:1")
    if ratio_width >= ratio_height:
        height = short_edge
        width = short_edge * ratio_width / ratio_height
    else:
        width = short_edge
        height = short_edge * ratio_height / ratio_width
    width = max(multiple, int(round(width / multiple)) * multiple)
    height = max(multiple, int(round(height / multiple)) * multiple)
    budget = video.max_pixels
    if budget is not None and width * height > budget:
        # Fit the long edge to the budget directly (the short edge is the
        # card's trained edge), then halve whichever edge is longer until it
        # fits: a logarithmic number of steps whatever the card's numbers.
        if width >= height:
            width = max(multiple, (budget // height) // multiple * multiple)
        else:
            height = max(multiple, (budget // width) // multiple * multiple)
        while width * height > budget and max(width, height) > multiple:
            if width >= height:
                width = max(multiple, (width // 2) // multiple * multiple)
            else:
                height = max(multiple, (height // 2) // multiple * multiple)
    if video.min_short_edge is not None and min(width, height) < video.min_short_edge:
        raise PlanError(f"canvas edges must be at least {video.min_short_edge}")
    return width, height


def choose_motion_canvas(request: RenderRequest, model: VideoModel) -> tuple[int, int]:
    """Fit Motion ratios with Core's 64-grid policy, then check card bounds."""
    if request.size is not None:
        return choose_canvas(request, model, workflow_grid=64)
    short_edge = model.video.default_short_edge
    if request.canvas == "draft" and short_edge is not None:
        short_edge = draft_short_edge(
            short_edge, math.lcm(model.video.canvas_multiple, 64)
        )
    width, height = resolve_motion_canvas(
        None, short_edge, request.aspect_ratio, model.video.max_pixels
    )
    # Core fits both edges when a ratio exceeds the pixel budget. Reusing
    # that policy avoids rejecting a valid ratio or silently making it square.
    fitted = request.model_copy(update={"size": f"{width}x{height}"})
    return choose_canvas(fitted, model, workflow_grid=64)


def frame_count(seconds: int, model: VideoModel) -> int:
    """Frames on the card's grid for the requested length, rounded up to the grid."""
    video = model.video
    frames = seconds * video.fps
    multiple, offset = video.frame_grid_multiple, video.frame_grid_offset
    if multiple <= 1:
        return frames
    k = max(1, math.ceil((frames - offset) / multiple))
    return k * multiple + offset


def video_lane(node: FleetNode) -> str | None:
    """The node's compute-specific comfy tag, the one that can serve a render.

    The bare ``comfy`` tag is the engine family, not a lane: a card places on
    ``comfy-cuda`` or ``comfy-rocm``. Planning and readiness share this rule.
    """
    return next(
        (
            tag
            for tag in node.backends
            if tag in ("comfy-cuda", "comfy-rocm", "mlx_video-metal")
        ),
        None,
    )


def instance_supports_workflow(
    instance: PlacedModel,
    model: VideoModel,
    workflow: WorkflowSettings,
    *,
    has_image_reference: bool = False,
) -> bool:
    """Match advanced controls to a placement's own issued engine feature set."""
    needed = needed_features(
        instance, workflow, has_image_reference=has_image_reference
    )
    return not needed or needed <= available_features(instance, model)


def available_features(instance: PlacedModel, model: VideoModel) -> set[str]:
    """The engine features this placement's renderer was issued for the card."""
    if (
        "engine_feature_builds" not in model.video.model_fields_set
        and instance.backend == "mlx_video-metal"
    ):
        # Absence means an older Core. An explicitly empty/new map remains
        # authoritative, including when it withdraws a legacy build's feature.
        return {
            str(feature) for feature in legacy_native_features(instance.engine_build)
        }
    key = engine_feature_key(instance.engine_build)
    return set() if key is None else set(model.video.engine_feature_builds.get(key, []))


def needed_features(
    instance: PlacedModel,
    workflow: WorkflowSettings,
    *,
    has_image_reference: bool = False,
) -> set[ExecutionFeature]:
    """The issued engine features a workflow needs on this placement."""
    needed: set[ExecutionFeature] = set()
    if workflow.pipeline == "hq_two_stage":
        needed.add("hq_two_stage")
    if workflow.pipeline == "dfr" and not has_image_reference:
        # Core's stock image-conditioned DFR path needs no mask bridge.
        needed.add("dfr")
    if workflow.editing is not None:
        needed.add(workflow.editing.operation)
    if workflow.prompt_relay is not None:
        needed.add("prompt_relay")
    if workflow.union_control is not None:
        needed.add("union_control")
    if workflow.motion_tracks is not None:
        needed.add("motion_tracks")
    if workflow.inpainting is not None:
        needed.add("inpaint")
    if (
        workflow.audio_conditioning is not None
        and instance.backend == "mlx_video-metal"
    ):
        needed.add("audio_conditioning")
    return needed


def host_nodes(
    model_id: str, nodes: list[FleetNode], placed: list[PlacedModel]
) -> list[tuple[FleetNode, str]]:
    """Every node holding the model ready on a video engine, with its engine lane."""
    by_id = {node.node_id: node for node in nodes}
    found: list[tuple[FleetNode, str]] = []
    for instance in placed:
        if (
            instance.model_id != model_id
            or not instance.ready
            or instance.system_role is not None
        ):
            # A fabric-managed placement (the steward) is never a render host.
            continue
        for node_id in instance.node_ids:
            node = by_id.get(node_id)
            if node is None:
                continue
            lane = instance.backend or video_lane(node)
            if lane not in ("comfy-cuda", "comfy-rocm", "mlx_video-metal"):
                # A placement on a node without a video engine cannot render.
                continue
            found.append((node, lane))
            break
    return found


def host_node(
    model_id: str, nodes: list[FleetNode], placed: list[PlacedModel]
) -> tuple[FleetNode, str] | None:
    """The node holding the model and its engine lane, when the model is placed."""
    found = host_nodes(model_id, nodes, placed)
    return found[0] if found else None


def render_host(
    model: VideoModel, nodes: list[FleetNode], placed: list[PlacedModel]
) -> tuple[str | None, str | None]:
    """The name of the node holding the model and its engine lane, when placed."""
    found = host_node(model.id, nodes, placed)
    return (None, None) if found is None else (found[0].friendly_name, found[1])


def host_key(node: FleetNode) -> str:
    """What the studio learns a host's speed under.

    The installation id survives restarts and renames; the node id does not
    survive a restart. A host too old to publish the id is known by its name.
    """
    return node.install_id or node.friendly_name


def listed_passes(model: VideoModel, sampler: str, steps: int) -> int | None:
    """Evaluations ``sampler`` makes over ``steps``, if the card lists the sampler.

    The page prices a shot from the card's published sampler list and the
    pass counts beside it; pricing through the same list here keeps the
    plan's figure the page's figure, including for a host that lists none.
    """
    return model_passes(sampler, steps) if sampler in model.video.samplers else None


def card_speed(
    model: VideoModel,
    nodes: list[FleetNode],
    placed: list[PlacedModel],
    timings: Sequence[Timing],
) -> HostSpeed | None:
    """What the host holding ``model`` has learned about it, if it is placed."""
    if is_ltx(model):
        # H3's canvas-volume equation is not an LTX cost model.
        return None
    found = host_node(model.id, nodes, placed)
    return None if found is None else learn(timings, host_key(found[0]), model.id)


ENGINE_DEFAULT_SAMPLER: Final = "res_multistep"
"""The sampler the engine uses when neither the request nor the card names one."""

ENGINE_DEFAULT_SCHEDULER: Final = "simple"
"""The schedule the engine uses when neither the request nor the card names one."""


def _shift(
    requested: float | None, adapter: float | None, card: float | None
) -> tuple[float | None, ShiftSource]:
    """One shift and its source: the request, the adapter, the card, or the model."""
    if requested is not None:
        return requested, "request"
    if adapter is not None:
        return adapter, "adapter"
    if card is not None:
        return card, "card"
    return None, "model"


def choose_engine_settings(
    request: RenderRequest, model: VideoModel, mode: VideoMode, adapter: str | None
) -> tuple[
    str | None,
    str | None,
    float | None,
    ShiftSource,
    float | None,
    ShiftSource,
    ReferenceSizing | None,
]:
    """The sampler, schedule, both shifts with their sources, and the reference sizing.

    Every value is the engine's own: a sampler or schedule is accepted when
    the card's engine lists it, and the defaults are the ones the engine
    publishes. The studio adds no recommendation of its own. A card from a
    host that publishes no lists accepts only the defaults, which is what
    that host renders anyway.
    """
    video = model.video
    if is_ltx(model):
        if any(
            value is not None
            for value in (
                request.lora,
                request.lora_strength,
                request.video_shift,
                request.audio_shift,
                request.reference_fidelity,
            )
        ):
            raise PlanError(
                "LTX-2.5 does not accept H3 adapters, sigma shifts or reference sizing"
            )
        if request.pipeline == "dfr" and request.sampler not in (None, "euler"):
            raise PlanError("DFR uses its fixed Euler sampler")
        if (
            request.inpainting is not None or request.pipeline == "inpaint"
        ) and request.sampler not in (None, "euler_ancestral"):
            raise PlanError(
                "Inpainting uses fixed ancestral base and Euler refinement samplers"
            )
        if request.pipeline == "hq_two_stage" and request.sampler is not None:
            raise PlanError("HQ uses its fixed Res2s sampler; omit sampler overrides")
        if request.sampler is not None and request.sampler not in video.samplers:
            raise PlanError(
                "the selected LTX engine does not offer this explicit sampler"
            )
        # A workflow that publishes its own sampler (Union and motion paths on
        # their stage, for one) runs with it; another on the card's list is
        # still not one this workflow takes.
        in_effect = (
            request.pipeline
            or (request.editing.operation if request.editing is not None else None)
            or ("inpaint" if request.inpainting is not None else None)
            or ("motion_tracks" if request.motion_tracks is not None else None)
            or (
                "dev_two_stage"
                if video.transformer_variant == "dev"
                else "distilled_two_stage"
            )
        )
        published = video.known_workflow_defaults().get(in_effect)
        if (
            request.sampler is not None
            and published is not None
            and request.sampler != published.sampler
        ):
            raise PlanError(
                f"{WORKFLOW_WORDS.get(in_effect, in_effect)} uses its own "
                f"{published.sampler} sampler; leave the sampler unset"
            )
        if request.scheduler is not None:
            raise PlanError("LTX uses its fixed family schedule")
        return request.sampler, None, None, "model", None, "model", None
    default_sampler = video.default_sampler or ENGINE_DEFAULT_SAMPLER
    default_scheduler = video.default_scheduler or ENGINE_DEFAULT_SCHEDULER
    sampler = request.sampler or default_sampler
    if sampler != default_sampler and sampler not in video.samplers:
        raise PlanError(f"sampler {sampler} is not one this card's engine offers")
    scheduler = request.scheduler or default_scheduler
    if scheduler != default_scheduler and scheduler not in video.schedulers:
        raise PlanError(f"schedule {scheduler} is not one this card's engine offers")
    low, high = (
        (float(video.shift_bounds[0]), float(video.shift_bounds[1]))
        if len(video.shift_bounds) == 2
        else SHIFT_BOUNDS
    )
    for name, value in (("video", request.video_shift), ("audio", request.audio_shift)):
        if value is not None and not low <= value <= high:
            raise PlanError(f"the {name} shift must be {low} to {high}")
    chosen = next((a for a in video.adapters if a.name == adapter), None)
    video_shift, video_from = _shift(
        request.video_shift,
        None
        if chosen is None or chosen.video_shift is None
        else float(chosen.video_shift),
        None if video.video_shift is None else float(video.video_shift),
    )
    audio_shift, audio_from = _shift(
        request.audio_shift,
        None
        if chosen is None or chosen.audio_shift is None
        else float(chosen.audio_shift),
        None if video.audio_shift is None else float(video.audio_shift),
    )
    fidelity: ReferenceSizing | None = None
    if request.reference_fidelity is not None and mode != "ref2va":
        raise PlanError("reference sizing applies only to a reference render")
    if mode == "ref2va":
        fidelity = request.reference_fidelity or (
            "max" if video.default_reference_fidelity == "max" else "match"
        )
    return (
        sampler,
        scheduler,
        video_shift,
        video_from,
        audio_shift,
        audio_from,
        fidelity,
    )


def resolve_workflow(
    request: RenderRequest,
    model: VideoModel,
    mode: VideoMode,
    catalog: Sequence[VideoModel] = (),
) -> WorkflowSettings:
    """Resolve LTX controls and refuse choices absent from the card metadata.

    `catalog` lets a refusal say whether another card offers what this one
    does not.
    """
    settings = WorkflowSettings.model_validate(
        request.model_dump(include=set(WorkflowSettings.model_fields))
    )
    if not is_ltx(model):
        if settings != WorkflowSettings():
            raise PlanError("LTX workflow controls require an LTX-2.5 card")
        return settings
    video = model.video
    variant = video.transformer_variant
    if variant not in ("distilled", "dev"):
        raise PlanError("the LTX card must declare its transformer variant")
    pipeline = request.pipeline or (
        "inpaint"
        if request.inpainting is not None
        else "motion_tracks"
        if request.motion_tracks is not None
        else request.editing.operation
        if request.editing is not None
        else "distilled_two_stage"
        if variant == "distilled"
        else "dev_two_stage"
    )
    if pipeline not in video.pipelines or mode not in video.pipeline_modes.get(
        pipeline, []
    ):
        offered_elsewhere = any(
            pipeline in other.video.pipelines
            and mode in other.video.pipeline_modes.get(pipeline, [])
            for other in catalog
            if other.id != model.id
        )
        raise PlanError(
            f"{WORKFLOW_WORDS.get(pipeline, pipeline)} is not offered for "
            f"{mode_word(mode)} shots on this card. "
            + (
                "Another card in the model menu offers it"
                if offered_elsewhere
                else "Choose another workflow"
            )
        )
    decoder = request.decoder or "convolutional"
    if decoder not in video.decoders or mode not in video.decoder_modes.get(
        decoder, []
    ):
        raise PlanError(
            f"The {DECODER_WORDS.get(decoder, decoder)} decoder is not offered for "
            f"{mode_word(mode)} shots on this card. Choose the standard decoder"
        )
    if pipeline in ("retake", "extend"):
        if request.editing is None or pipeline != request.editing.operation:
            raise PlanError("an editing pipeline needs matching editing controls")
    elif request.editing is not None:
        raise PlanError("editing cannot select a generation pipeline")
    elif (pipeline in ("distilled_two_stage", "dfr", "motion_tracks", "inpaint")) != (
        variant == "distilled"
    ):
        raise PlanError("the workflow does not match the selected transformer variant")
    if request.temporal_upscalings:
        if (
            pipeline != "dfr"
            or not video.temporal_upscaling
            or mode not in video.temporal_upscaling_modes
        ):
            raise PlanError(
                "temporal upscaling requires DFR and its selected temporal upscaler"
            )
    if pipeline == "dfr" and request.duration != "fixed":
        raise PlanError("DFR currently requires fixed duration")
    if (
        request.generated_keyframe_interval is not None
        and not video.generated_keyframes
    ):
        raise PlanError("the selected artifact does not support generated keyframes")
    if request.duration == "auto":
        minimum = request.duration_min_seconds or video.min_seconds
        # Core bounds an automatic duration with a blank length by the card's
        # longest clip, so the plan does too.
        maximum = request.seconds or video.max_seconds
        if not video.automatic_duration or mode not in video.automatic_duration_modes:
            raise PlanError(
                "automatic duration is unavailable on this selected artifact"
            )
        if (
            not video.min_seconds <= minimum <= maximum <= video.max_seconds
            or frame_count(minimum, model) > maximum * video.fps
        ):
            raise PlanError(
                "automatic duration bounds contain no complete trained frame grid"
            )
        if any(
            r.at_seconds is not None and r.at_seconds >= minimum
            for r in request.references
        ):
            raise PlanError(
                "timed keyframes must precede the automatic duration lower bound"
            )
    elif request.duration_min_seconds is not None:
        raise PlanError("a duration lower bound requires automatic duration")
    if variant == "distilled" and (
        request.guidance is not None or request.negative_prompt is not None
    ):
        raise PlanError(
            "distilled LTX stages do not accept guided negative conditioning"
        )
    if request.guidance is not None and (
        video.guidance is None or request.editing is not None
    ):
        raise PlanError("this workflow does not offer per-modality guidance")
    if (
        mode == "ref2va"
        and request.audio_conditioning is None
        and request.editing is None
        and request.inpainting is None
    ):
        raise PlanError(
            "LTX reference mode needs audio conditioning or source-video editing"
        )
    roles = [r.role for r in request.references]
    if request.inpainting is not None or pipeline == "inpaint":
        if (
            request.inpainting is None
            or not video.inpainting
            or pipeline != "inpaint"
            or mode != "ref2va"
        ):
            raise PlanError(
                "Inpainting requires its selected pack, source controls "
                "and issued renderer"
            )
        if (
            roles.count("source") != 1
            or roles.count("mask") != 1
            or roles.count("first_frame") > 1
            or any(role not in ("source", "mask", "first_frame") for role in roles)
        ):
            raise PlanError(
                "Inpainting needs one source clip, one source-sized mask "
                "and an optional full-canvas opening"
            )
        if request.size is None or request.aspect_ratio is not None:
            raise PlanError("Inpainting needs an explicit output canvas")
        width, height = choose_canvas(request, model, workflow_grid=64)
        if min(width, height) < 128 or max(width, height) > 4096:
            raise PlanError(
                "Inpainting canvas edges must be 128 to 4096 pixels "
                "on the 64-pixel grid"
            )
        if request.inpainting.left >= width or request.inpainting.top >= height:
            raise PlanError("The source position must be inside the output canvas")
        if (
            request.duration != "fixed"
            or request.temporal_upscalings
            or request.generated_keyframe_interval is not None
            or request.decoder not in (None, "convolutional")
            or any(
                value is not None
                for value in (
                    request.editing,
                    request.audio_conditioning,
                    request.union_control,
                    request.motion_tracks,
                    request.prompt_relay,
                    request.control_kind,
                    request.control_strength,
                    request.control_start,
                    request.control_end,
                )
            )
        ):
            raise PlanError(
                "Inpainting uses its own fixed workflow; omit temporal editing, "
                "other controls and H3 strengths"
            )
    elif request.motion_tracks is not None or pipeline == "motion_tracks":
        if (
            request.motion_tracks is None
            or not video.motion_tracks
            or pipeline != "motion_tracks"
        ):
            raise PlanError(
                "Motion Track requires its selected pack, controls and issued renderer"
            )
        if (
            roles.count("first_frame") != 1
            or roles.count("motion_tracks") != 1
            or len(roles) != 2
        ):
            raise PlanError(
                "Motion Track needs one opening image and one complete path asset"
            )
        if (
            request.union_control is not None
            or request.audio_conditioning is not None
            or request.editing is not None
            or request.prompt_relay is not None
            or request.generated_keyframe_interval is not None
            or request.duration != "fixed"
        ):
            raise PlanError("Motion Track uses its own fixed single-stage workflow")
        if any(
            value is not None
            for value in (
                request.control_kind,
                request.control_strength,
                request.control_start,
                request.control_end,
            )
        ):
            raise PlanError(
                "Motion Track uses its own strengths; omit H3 ControlNet settings"
            )
    elif request.union_control is not None:
        control = request.union_control
        if (
            not video.union_control
            or variant != "distilled"
            or pipeline != "distilled_two_stage"
        ):
            raise PlanError("Union needs its selected distilled pack and issued engine")
        if roles.count("control") != 1 or any(
            role not in ("control", "first_frame") for role in roles
        ):
            raise PlanError(
                "Union needs one aligned control video and an optional opening image"
            )
        if (
            request.duration != "fixed"
            or request.generated_keyframe_interval is not None
            or request.prompt_relay is not None
            or request.audio_conditioning is not None
            or request.editing is not None
        ):
            raise PlanError(
                "Union uses its fixed workflow without source conditioning, "
                "editing or scene relay"
            )
        if any(
            value is not None
            for value in (
                request.control_kind,
                request.control_strength,
                request.control_start,
                request.control_end,
            )
        ):
            raise PlanError(
                "Union uses its own adapter and guide strengths; "
                "omit H3 ControlNet settings"
            )
        if not control.preprocessed and not any(
            guide.kind == control.guide and (not guide.modes or mode in guide.modes)
            for guide in video.union_guides
        ):
            raise PlanError(
                "The selected Union pack cannot derive this guide; "
                "choose an available guide or supply a prepared clip"
            )
    elif request.audio_conditioning is not None:
        if not video.audio_conditioning or pipeline != "distilled_two_stage":
            raise PlanError(
                "source audio needs a declared distilled audio-conditioning workflow"
            )
        if roles.count("reference") != 1 or any(
            role not in ("reference", "first_frame", "last_frame", "keyframe")
            for role in roles
        ):
            raise PlanError(
                "audio conditioning needs one audio reference; "
                "image anchors are optional"
            )
    elif request.editing is not None:
        if request.editing.operation not in video.editing or roles != ["source"]:
            raise PlanError(
                "editing needs an offered operation and exactly one source video"
            )
        if request.size is None or request.aspect_ratio is not None:
            raise PlanError("editing needs an explicit source-matching canvas size")
        aligned = (
            frame_count(request.seconds or blank_seconds(model), model) / video.fps
        )
        if (
            request.editing.end_seconds is not None
            and request.editing.end_seconds > aligned
        ):
            raise PlanError("the retake region extends beyond the output duration")
    elif any(role not in ("first_frame", "last_frame", "keyframe") for role in roles):
        raise PlanError(
            "source media needs explicit audio conditioning or video editing"
        )
    if request.audio_conditioning is not None or request.editing is not None:
        if (
            request.duration != "fixed"
            or request.generated_keyframe_interval is not None
            or request.prompt_relay is not None
            or (request.audio_conditioning is not None and request.editing is not None)
        ):
            raise PlanError(
                "source conditioning and editing are separate fixed-duration workflows"
            )
    if request.prompt_relay is not None:
        if not video.prompt_relay or request.duration != "fixed":
            raise PlanError(
                "timed scene prompts need a declared fixed-duration workflow"
            )
        if (
            len(request.prompt)
            + sum(len(segment.prompt) for segment in request.prompt_relay.segments)
            > MAX_PROMPT_CHARS
        ):
            raise PlanError("global and scene prompts exceed the combined prompt limit")
        if (
            len(request.prompt_relay.segments)
            > (frame_count(request.seconds or blank_seconds(model), model) - 1) // 8 + 1
        ):
            raise PlanError("each scene must occupy a complete latent frame")
    defaults = video.known_workflow_defaults().get(pipeline)
    default_guidance = defaults.guidance if defaults is not None else video.guidance
    return settings.model_copy(
        update={
            "pipeline": pipeline,
            "decoder": decoder,
            "generated_keyframe_interval": (request.generated_keyframe_interval or 24)
            if pipeline == "dfr"
            else request.generated_keyframe_interval,
            "guidance": request.guidance
            or (default_guidance if request.editing is None else None),
            "duration_min_seconds": (request.duration_min_seconds or video.min_seconds)
            if request.duration == "auto"
            else None,
        }
    )


def resolved_parameters(
    plan: RenderPlan, request: RenderRequest
) -> dict[str, JsonValue]:
    """The resolved HTTP parameters, also used to fingerprint an LTX timing context."""
    parameters: dict[str, JsonValue] = {
        "model": plan.model,
        "prompt": request.prompt,
        "mode": plan.mode,
        "seconds": plan.seconds,
        "size": f"{plan.width}x{plan.height}",
        "steps": plan.steps,
        "audio": plan.audio,
        "references": [r.model_dump(mode="json") for r in request.references],
    }
    for name in WorkflowSettings.model_fields:
        value = plan.model_dump(mode="json")[name]
        # Omit the inactive extension so baseline requests remain compatible
        # with hosts whose schema predates temporal refinement.
        if value is not None and (name != "temporal_upscalings" or value != 0):
            parameters[name] = value
    return parameters


def plan_render(
    request: RenderRequest,
    models: list[VideoModel],
    nodes: list[FleetNode],
    placed: list[PlacedModel],
    *,
    default_model: str | None,
    timings: Sequence[Timing] = (),
    media: MediaFacts | None = None,
    unreadable: Collection[str] = (),
) -> RenderPlan:
    """Resolve one request into the plan the studio would submit.

    ``timings`` are the finished renders the estimate learns from; without
    them the plan carries no estimate. ``media`` is what the library knows
    about the attachments, so a source that cannot fit is refused here
    rather than on the host; without it nothing is checked. ``unreadable``
    names catalog cards this release skipped, so asking for one says why.
    """
    mode = derive_mode(request)
    model = choose_model(
        request, models, nodes, placed, default_model, mode, unreadable
    )
    if request.mode is not None:
        # Core refuses a chosen mode that the attachments contradict, but only
        # once the render is submitted; say here what to change. A card that
        # cannot serve the mode at all has already said so.
        implied = derive_mode(request.model_copy(update={"mode": None}))
        if implied != request.mode:
            raise PlanError(MODE_MISMATCH[(request.mode, implied)])
    video = model.video
    workflow = resolve_workflow(request, model, mode, models)
    eligible = [
        instance
        for instance in placed
        if instance_supports_workflow(
            instance,
            model,
            workflow,
            has_image_reference=any(
                reference.role in ("first_frame", "last_frame", "keyframe")
                for reference in request.references
            ),
        )
    ]
    if (
        is_ltx(model)
        and host_nodes(model.id, nodes, placed)
        and not host_nodes(model.id, nodes, eligible)
    ):
        anchored = any(
            reference.role in ("first_frame", "last_frame", "keyframe")
            for reference in request.references
        )
        # What the placed renderers lack, so the person knows what to update.
        missing = sorted(
            {
                feature
                for instance in placed
                if instance.model_id == model.id and instance.ready
                for feature in needed_features(
                    instance, workflow, has_image_reference=anchored
                )
                if feature not in available_features(instance, model)
            }
        )
        raise PlanError(
            "This workflow needs a renderer with "
            f"{listed([FEATURE_WORDS.get(feature, feature) for feature in missing])}"
            ", which the host's renderer does not have. "
            "Update Skulk on that host if it is older, then reload the model "
            "so it runs on the newer engine, and plan again"
        )
    defaults = (
        video.known_workflow_defaults().get(workflow.pipeline)
        if workflow.pipeline is not None
        else None
    )
    # Core renders a blank fixed length at the card's minimum and a blank
    # automatic one up to its maximum; the plan says the length it submits,
    # which is the Studio's blank default for a fixed shot.
    seconds = (
        request.seconds
        if request.seconds is not None
        else video.max_seconds
        if request.duration == "auto"
        else blank_seconds(model)
    )
    if not video.min_seconds <= seconds <= video.max_seconds:
        raise PlanError(
            f"clip length must be {video.min_seconds} to {video.max_seconds} seconds"
        )
    if any(
        reference.role == "keyframe"
        and reference.at_seconds is not None
        and reference.at_seconds > seconds
        for reference in request.references
    ):
        # The request may leave the length to the card; the anchors must
        # still fall inside the clip that will be rendered.
        raise PlanError(
            f"a timed keyframe lies past the end of the {seconds} second clip"
        )
    adapter, steps, adapter_strength, adapter_warning = (
        (
            None,
            request.steps
            or (defaults.base_steps if defaults is not None else video.default_steps),
            None,
            None,
        )
        if is_ltx(model)
        else choose_adapter(request, model, mode, models)
    )
    if is_ltx(model) and video.transformer_variant == "distilled" and steps != 8:
        raise PlanError(
            "Motion Track uses a fixed eight-step single-stage schedule"
            if workflow.motion_tracks is not None
            else "LTX distilled uses a fixed 8-step base and 3-step refinement schedule"
        )
    (
        sampler,
        scheduler,
        video_shift,
        video_shift_from,
        audio_shift,
        audio_shift_from,
        reference_fidelity,
    ) = choose_engine_settings(request, model, mode, adapter)
    width, height = (
        choose_motion_canvas(request, model)
        if workflow.motion_tracks is not None
        else choose_canvas(
            request,
            model,
            workflow_grid=128
            if workflow.union_control is not None
            else 64
            if workflow.inpainting is not None
            else None,
        )
    )
    frames = frame_count(seconds, model)
    if video.reference_limits is not None:
        # Core refuses these only once the files are uploaded.
        refusal = reference_limit_refusal(
            request, video.reference_limits, media.kinds if media is not None else {}
        )
        if refusal is not None:
            raise PlanError(refusal)
    if media is not None:
        refusal = source_refusal(
            request,
            workflow,
            fps=video.fps,
            width=width,
            height=height,
            frames=frames,
            media=media,
        )
        if refusal is not None:
            raise PlanError(refusal)
    temporal_factor = 2**workflow.temporal_upscalings
    # Keyframes anchor the base stage, which samples the card's rate before
    # temporal x2 doubles the timeline; they collide or not on that grid.
    base_frames = frames
    frames = (frames - 1) * temporal_factor + 1
    if workflow.motion_tracks is not None:
        try:
            validate_motion_geometry(width, height, frames)
        except ValueError as error:
            raise PlanError(str(error)) from error
    landing = [
        min(base_frames - 1, max(0, round(reference.at_seconds * video.fps)))
        for reference in request.references
        if reference.role == "keyframe" and reference.at_seconds is not None
    ]
    roles = {reference.role for reference in request.references}
    # The first and last frames anchor frames 0 and the last one; a timed
    # keyframe that lands there would compete with them.
    if "first_frame" in roles:
        landing.append(0)
    if "last_frame" in roles:
        landing.append(base_frames - 1)
    if len(set(landing)) != len(landing):
        # Distinct times can still snap to one frame at the card's rate; one
        # guide per frame is the promise, so the plan refuses rather than
        # letting two pictures compete at one position.
        raise PlanError("two keyframes land on the same frame")
    guided = "control" in roles and workflow.union_control is None
    control_kind = choose_guide(request, model, mode) if guided else None
    steered = (guided or "mask" in roles) and workflow.inpainting is None
    if steered and not carries_controlnet(model, mode):
        # A mask means nothing without the patch that reads it; the host
        # would refuse the job, so the plan says so first.
        raise PlanError(
            f"This card has no ControlNet for {mode_word(mode)} shots, which "
            "regenerating a painted region needs. Choose a card that has one"
        )
    host, lane = render_host(model, nodes, eligible)
    speed = card_speed(model, nodes, eligible, timings)
    warnings: list[str] = []
    if adapter_warning is not None:
        warnings.append(adapter_warning)
    if request.size is None and request.aspect_ratio is not None:
        wanted_w, wanted_h = _parse_ratio(request.aspect_ratio)
        if abs((width / height) / (wanted_w / wanted_h) - 1.0) > RATIO_TOLERANCE:
            # The card's pixel budget kept the trained short edge and shortened
            # the long one (what the engine does when it derives the canvas):
            # the caller sees the shape it will get rather than a silent change.
            warnings.append(
                f"canvas fitted to the card's pixel budget: {width}x{height} "
                f"instead of {request.aspect_ratio}; pass size to choose another"
            )
    if host is None:
        warnings.append(
            "the model is not placed on any node; a start will fail until it is"
        )
    if request.audio and not video.audio_output:
        raise PlanError("the card renders no audio track")
    display_name = (model.license.display_name if model.license else None) or (
        MODEL_DISPLAY_NAME if is_h3(model) else "LTX-2.5" if is_ltx(model) else model.id
    )
    plan = RenderPlan(
        **workflow.model_dump(),
        plan_digest="0" * 64,
        model=model.id,
        family=model.family or ("minimax-h3" if is_h3(model) else ""),
        display_name=display_name,
        mode=mode,
        seconds=seconds,
        frames=frames,
        fps=video.fps * temporal_factor,
        width=width,
        height=height,
        canvas_from=(
            "size"
            if request.size is not None
            else "aspect_ratio"
            if request.aspect_ratio is not None
            else "card"
        ),
        canvas_edge=(
            None
            if request.size is not None
            else "draft"
            if request.canvas == "draft"
            else "trained"
        ),
        steps=steps,
        sampling_stage_steps=(steps, *defaults.sampling_stage_steps[1:])
        if defaults is not None
        else (
            *video.sampling_stage_steps,
            *((4,) if workflow.temporal_upscalings else ()),
        )
        if workflow.pipeline in ("distilled_two_stage", "dfr")
        else (),
        adapter=adapter,
        adapter_strength=adapter_strength,
        seed=request.seed,
        sampler=sampler,
        scheduler=scheduler,
        video_shift=video_shift,
        audio_shift=audio_shift,
        video_shift_from=video_shift_from,
        audio_shift_from=audio_shift_from,
        reference_fidelity=reference_fidelity,
        control_kind=control_kind,
        control_strength=request.control_strength if steered else None,
        control_start=(request.control_start or 0.0) if steered else None,
        control_end=(1.0 if request.control_end is None else request.control_end)
        if steered
        else None,
        audio=request.audio,
        lane=lane,
        render_host=host,
        estimated_seconds=estimate_seconds(
            speed,
            listed_passes(model, sampler, steps) if sampler is not None else None,
            canvas_volume(width, height, frames),
        ),
        estimate_basis=estimate_basis(speed) if host is not None else None,
        license_notice=model.license.notice if model.license else None,
        warnings=tuple(warnings),
    )
    if is_ltx(model):
        candidates = [
            instance
            for instance in eligible
            if instance.model_id == model.id
            and instance.ready
            and instance.system_role is None
        ]
        identity = candidates[0].execution_identity if len(candidates) == 1 else None
        parameters = resolved_parameters(plan, request)
        key = (
            exact_timing_key(identity, parameters)
            if identity is not None and plan.duration == "fixed"
            else None
        )
        estimate = estimate_exact(timings, key)
        plan = plan.model_copy(
            update={
                "estimated_seconds": estimate,
                "estimate_basis": "Measured matching LTX workflow, host and build"
                if estimate is not None
                else "No matching LTX timing on this host, card and engine build",
            }
        )
    # Every reviewed field binds the digest: the resolved plan itself plus the
    # request facts the submission carries that the plan does not repeat. The
    # warnings are not reviewed values: they explain how the plan was reached
    # from the request, and a request that names the plan's own adapter
    # reaches the same render as one whose carried-over adapter was dropped.
    # The strength binds as the plan's effective adapter_strength, which is
    # what the submission sends; the request's own is not repeated, so a
    # strength dropped with its adapter does not change the reviewed render.
    # An unset field is left out, so a field a later release adds, unset on
    # every plan made before it, leaves those plans' digests as they were.
    reviewed: dict[str, JsonValue] = {
        "plan": {
            key: value
            for key, value in plan.model_dump(mode="json").items()
            if value is not None
            and key
            not in (
                "plan_digest",
                "canvas_from",
                "canvas_edge",
                "warnings",
                "video_shift_from",
                "audio_shift_from",
                # The estimate learns from every finished render, so it moves
                # between a review and its start without the render moving.
                "estimated_seconds",
                "estimate_basis",
            )
        },
        "prompt": request.prompt,
        "references": [reference.model_dump() for reference in request.references],
    }
    digest = hashlib.sha256(
        json.dumps(
            reviewed, sort_keys=True, separators=(",", ":"), ensure_ascii=True
        ).encode()
    ).hexdigest()
    return plan.model_copy(update={"plan_digest": digest})


def offered_guides(model: VideoModel, mode: VideoMode) -> tuple[GuideKind, ...]:
    """The guides the card derives for ``mode``, as its host publishes them."""
    kinds: list[GuideKind] = []
    for guide in model.video.guides:
        if guide.modes and mode not in guide.modes:
            continue
        if guide.kind == "pose" or guide.kind == "depth" or guide.kind == "edges":
            kinds.append(guide.kind)
    return tuple(kinds)


def carries_controlnet(model: VideoModel, mode: VideoMode) -> bool:
    """Whether the card's host publishes a ControlNet the render can use for ``mode``.

    A guide listed for the mode proves one; so does the ControlNet's default
    strength, which the host publishes only when the card carries the patch.
    A host from before either was published proves nothing, and a mask is
    refused rather than sent to fail on the engine.
    """
    return (
        bool(offered_guides(model, mode))
        or model.video.default_control_strength is not None
    )


def choose_guide(
    request: RenderRequest, model: VideoModel, mode: VideoMode
) -> GuideKind:
    """The guide a control clip gives: the shot's, else the card's default.

    The host publishes a default only when it can derive one, so a card whose
    preprocessors are not installed (edges alone, say) publishes none; the
    shot then takes the first guide the card derives for the mode, which is
    what the page shows as the default, and the resolved kind is sent. A kind
    the card cannot derive for the mode is refused with the kinds it can,
    before anything is sent.
    """
    offered = offered_guides(model, mode)
    default = model.video.default_guide
    kind: str
    if request.control_kind is not None:
        kind = request.control_kind
    elif default is not None and default in offered:
        kind = default
    elif offered:
        kind = offered[0]
    else:
        kind = default or "pose"
    for candidate in offered:
        if candidate == kind:
            return candidate
    raise PlanError(
        f"This card cannot make a {kind} guide for {mode_word(mode)} shots"
        + (f"; it makes {listed(list(offered))} guides" if offered else "")
    )


def first_mode(modes: Sequence[str]) -> VideoMode:
    """A mode the card declares that this studio can render, else text to video.

    A card's modes are free text on the wire; only these three are modes the
    planner knows, and a card's adapters are restricted to the modes it serves.
    """
    for mode in modes:
        if mode == "t2va" or mode == "fl2va" or mode == "ref2va":
            return mode
    return "t2va"


def _note(steps: int, adapter: str | None) -> str:
    """`4 steps · turbo_4step`, cut to the field's bound.

    A card may name an adapter at far greater length than the note allows,
    and a note that will not validate would fail the whole readiness reply.
    """
    head = f"{steps} steps"
    if adapter is None:
        return f"{head} · no adapter"
    room = 64 - len(head) - len(" · ")
    shown = adapter if len(adapter) <= room else adapter[: max(1, room - 1)] + "…"
    return f"{head} · {shown}"


def preset_title(steps: int, adapter: str | None) -> str:
    """What a preset reads: what it is, not a verdict on how good it looks.

    A step-distilled adapter is what the engine's own H3 templates start
    from, so its presets read ``Turbo 4`` and ``Turbo 8``; the card's full
    schedule with no adapter reads ``Full 20``. Which is best for a shot is
    the operator's call, made by rendering and comparing.
    """
    return f"{'Turbo' if adapter is not None else 'Full'} {steps}"


def quality_options(
    model: VideoModel, speed: HostSpeed | None, mode: VideoMode = "t2va"
) -> tuple[QualityOption, ...]:
    """The presets of a card: its step-distilled adapters fewest steps first, then full.

    The planner takes the fewest-step adapter when a request names none and
    drops the adapter when a step count is given, so without a control the
    studio renders everything at the fastest setting and cannot ask for the
    middle. Each preset is a starting point: the values it sets are the
    engine's defaults for that adapter, and every one can be changed.
    """

    # The estimate is for the card's own default canvas and shortest clip at
    # its default sampler, so the figures on the presets compare with each
    # other rather than with a shot.
    width, height = choose_canvas(RenderRequest(prompt="x"), model)
    volume = canvas_volume(width, height, frame_count(model.video.min_seconds, model))
    sampler = model.video.default_sampler or ENGINE_DEFAULT_SAMPLER
    usable = sorted(
        (
            a
            for a in model.video.adapters
            if a.steps and (not a.modes or mode in a.modes)
        ),
        key=lambda a: a.steps or 0,
    )
    names: list[str] = ["draft", "standard"]
    options: list[QualityOption] = []
    for adapter, name in zip(usable, names, strict=False):
        steps = adapter.steps or model.video.default_steps
        options.append(
            QualityOption(
                model=model.id,
                name="draft" if name == "draft" else "standard",
                title=preset_title(steps, adapter.name),
                adapter=adapter.name,
                steps=steps,
                note=_note(steps, adapter.name),
                estimated_seconds=estimate_seconds(
                    speed, listed_passes(model, sampler, steps), volume
                ),
            )
        )
    full = model.video.default_steps
    options.append(
        QualityOption(
            model=model.id,
            name="best",
            title=preset_title(full, None),
            adapter=None,
            steps=full,
            note=_note(full, None),
            estimated_seconds=estimate_seconds(
                speed, listed_passes(model, sampler, full), volume
            ),
        )
    )
    return tuple(options)


def card_engine(model: VideoModel, speed: HostSpeed | None) -> CardEngine:
    """The engine-tier facts of one card, priced by what its host has learned.

    The two short edges are the ones ``choose_canvas`` renders a ratio at.
    """
    video = model.video
    trained = video.default_short_edge or 768
    multiple = video.canvas_multiple
    draft = draft_short_edge(trained, multiple)
    return CardEngine(
        model=model.id,
        family=model.family or ("minimax-h3" if is_h3(model) else ""),
        display_name=(model.license.display_name if model.license else None)
        or (
            "LTX-2.5"
            if is_ltx(model)
            else MODEL_DISPLAY_NAME
            if is_h3(model)
            else model.id
        ),
        license_name=model.license.name if model.license else None,
        license_url=model.license.url if model.license else None,
        license_notice=model.license.notice if model.license else None,
        min_seconds=video.min_seconds,
        max_seconds=video.max_seconds,
        min_short_edge=video.min_short_edge,
        transformer_variant="distilled"
        if video.transformer_variant == "distilled"
        else "dev"
        if video.transformer_variant == "dev"
        else None,
        pipelines=tuple(
            pipeline for pipeline in video.pipelines if known_pipeline(pipeline)
        ),
        pipeline_modes={
            pipeline: tuple(
                mode for mode in ("t2va", "fl2va", "ref2va") if mode in modes
            )
            for pipeline, modes in video.pipeline_modes.items()
            if known_pipeline(pipeline)
        },
        pipeline_defaults={
            pipeline: WorkflowDefaults(
                base_steps=value.base_steps,
                sampler=value.sampler,
                sampling_stage_steps=tuple(value.sampling_stage_steps),
                guidance=value.guidance,
            )
            for pipeline, value in video.known_workflow_defaults().items()
        },
        decoders=tuple(decoder for decoder in video.decoders if known_decoder(decoder)),
        decoder_modes={
            decoder: tuple(
                mode for mode in ("t2va", "fl2va", "ref2va") if mode in modes
            )
            for decoder, modes in video.decoder_modes.items()
            if known_decoder(decoder)
        },
        temporal_upscaling=video.temporal_upscaling,
        temporal_upscaling_modes=tuple(
            mode
            for mode in ("t2va", "fl2va", "ref2va")
            if mode in video.temporal_upscaling_modes
        ),
        generated_keyframes=video.generated_keyframes,
        automatic_duration=video.automatic_duration,
        automatic_duration_modes=tuple(
            mode
            for mode in ("t2va", "fl2va", "ref2va")
            if mode in video.automatic_duration_modes
        ),
        audio_conditioning=video.audio_conditioning,
        editing=tuple(
            operation
            for operation in ("retake", "extend")
            if operation in video.editing
        ),
        prompt_relay=video.prompt_relay,
        motion_tracks=video.motion_tracks,
        inpainting=video.inpainting,
        union_control=video.union_control,
        union_guides=tuple(
            GuideOption(
                kind=guide.kind,
                modes=tuple(
                    mode for mode in ("t2va", "fl2va", "ref2va") if mode in guide.modes
                ),
            )
            for guide in video.union_guides
            if guide.kind == "pose" or guide.kind == "depth" or guide.kind == "edges"
        ),
        guidance=video.guidance,
        sampling_stage_steps=tuple(video.sampling_stage_steps),
        default_steps=video.default_steps,
        canvas_multiple=multiple,
        trained_short_edge=trained,
        draft_short_edge=draft,
        max_pixels=video.max_pixels,
        adapters=tuple(
            AdapterOption(
                name=adapter.name,
                steps=adapter.steps,
                strength=None if adapter.strength is None else float(adapter.strength),
                modes=tuple(adapter.modes)[:8],
                video_shift=None
                if adapter.video_shift is None
                else float(adapter.video_shift),
                audio_shift=None
                if adapter.audio_shift is None
                else float(adapter.audio_shift),
            )
            for adapter in video.adapters
        )[:16],
        default_seconds=blank_seconds(model),
        fps=video.fps,
        frame_grid_multiple=video.frame_grid_multiple,
        frame_grid_offset=video.frame_grid_offset,
        speed=speed,
        samplers=tuple(video.samplers)[:64],
        sampler_passes=tuple(SAMPLER_PASSES.get(name) for name in video.samplers)[:64],
        default_sampler=video.default_sampler,
        schedulers=tuple(video.schedulers)[:32],
        default_scheduler=video.default_scheduler,
        video_shift=None if video.video_shift is None else float(video.video_shift),
        audio_shift=None if video.audio_shift is None else float(video.audio_shift),
        shift_bounds=(
            (float(video.shift_bounds[0]), float(video.shift_bounds[1]))
            if len(video.shift_bounds) == 2
            else SHIFT_BOUNDS
        ),
        reference_fidelities=tuple(
            sizing
            for sizing in ("match", "max")
            if sizing in video.reference_fidelities
        ),
        default_reference_fidelity=(
            "max"
            if video.default_reference_fidelity == "max"
            else "match"
            if video.default_reference_fidelity == "match"
            else None
        ),
        guides=tuple(
            GuideOption(
                kind=kind,
                modes=tuple(
                    mode
                    for mode in ("t2va", "fl2va", "ref2va")
                    if mode in video.modes and kind in offered_guides(model, mode)
                ),
            )
            for kind in ("pose", "depth", "edges")
            if any(
                kind in offered_guides(model, mode)
                for mode in ("t2va", "fl2va", "ref2va")
            )
        ),
        control_strength_bounds=(
            (
                float(video.control_strength_bounds[0]),
                float(video.control_strength_bounds[1]),
            )
            if len(video.control_strength_bounds) == 2
            else (0.0, CONTROL_STRENGTH_MAX)
        ),
        default_control_strength=(
            None
            if video.default_control_strength is None
            else float(video.default_control_strength)
        ),
        default_control_window=(
            (
                float(video.default_control_window[0]),
                float(video.default_control_window[1]),
            )
            if len(video.default_control_window) == 2
            else (0.0, 1.0)
        ),
        default_guide=(
            "pose"
            if video.default_guide == "pose"
            else "depth"
            if video.default_guide == "depth"
            else "edges"
            if video.default_guide == "edges"
            else None
        ),
    )
