"""Union is a source-bound LTX workflow with its own issued-feature admission."""

import json

import httpx
import pytest
from anyio import Path as AsyncPath
from pydantic import JsonValue, ValidationError
from skulk.api.types.api import VideoCapabilitySection
from skulk.provisioning.comfy_extension import published_extensions
from skulk.shared.models.model_cards import (
    ModelCard,
    VideoCompanionConfig,
    VideoCompanionKind,
)
from skulk.shared.models.video_support import video_request_supported
from skulk.shared.types.video import VideoGenerationTaskParams, VideoReferenceSpec

from foxlight_video_studio.contracts import Reference, RenderRequest
from foxlight_video_studio.planning import (
    PlanError,
    card_engine,
    plan_render,
    resolved_parameters,
)
from foxlight_video_studio.skulk_api import FleetNode, PlacedModel, SkulkApi, VideoModel
from foxlight_video_studio.workflows import UnionControl
from tests.test_ltx import FIXTURES, ltx_model

COMFY = "40c4fcdf513a4523e39d54a9d391908af8df8171"
BUILD = f"comfy@{COMFY}/torch@2.14.0+cu130/extension@sha256:{'c' * 64}"


async def union_model(*, processors: bool = True) -> VideoModel:
    """Expose the exact wire shape while keeping placement identities explicit."""
    payload = (
        await ltx_model("Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    ).model_dump(mode="json")
    payload["video"].update(
        union_control=True,
        union_guides=[{"kind": "edges", "modes": ["t2va", "fl2va"]}]
        if processors
        else [],
        engine_feature_builds={
            f"comfy@{COMFY}/extension@sha256:{'c' * 64}": ["union_control"]
        },
    )
    return VideoModel.model_validate_json(json.dumps(payload))


def placement(
    model: VideoModel, build: str = BUILD
) -> tuple[list[FleetNode], list[PlacedModel]]:
    """An otherwise unqualified compatible device remains eligible to attempt it."""
    return [
        FleetNode(
            node_id="new-device",
            friendly_name="Untested compatible GPU",
            backends=["comfy-cuda"],
        )
    ], [
        PlacedModel(
            model_id=model.id,
            node_ids=["new-device"],
            ready=True,
            backend="comfy-cuda",
            engine_build=build,
        )
    ]


def request(**changes: JsonValue) -> RenderRequest:
    """Create a bounded explicit Union shot with one actual control reference."""
    return RenderRequest.model_validate_json(
        json.dumps(
            {
                "prompt": "a fox",
                "seconds": 1,
                "size": "512x384",
                "references": [{"asset_sha256": "a" * 64, "role": "control"}],
                "union_control": {"guide": "edges", "guide_strength": 0.7},
                **changes,
            }
        )
    )


async def test_union_plan_keeps_its_controls_out_of_h3_and_qualification_gates() -> (
    None
):
    model = await union_model()
    nodes, placed = placement(model)
    shot = request()
    plan = plan_render(shot, [model], nodes, placed, default_model=None)
    assert plan.mode == "t2va" and plan.render_host == "Untested compatible GPU"
    assert plan.union_control == UnionControl(guide="edges", guide_strength=0.7)
    assert plan.pipeline == "distilled_two_stage"
    assert (
        plan.control_kind,
        plan.control_strength,
        plan.control_start,
        plan.control_end,
    ) == (None, None, None, None)
    assert resolved_parameters(plan, shot)["union_control"] == {
        "guide": "edges",
        "preprocessed": False,
        "adapter_strength": 1.0,
        "guide_strength": 0.7,
    }
    engine = card_engine(model, None)
    assert engine.union_control and engine.union_guides[0].kind == "edges"


async def test_prepared_union_does_not_require_a_native_processor() -> None:
    model = await union_model(processors=False)
    nodes, placed = placement(model)
    with pytest.raises(PlanError, match="cannot derive"):
        plan_render(request(), [model], nodes, placed, default_model=None)
    plan = plan_render(
        request(union_control={"guide": "pose", "preprocessed": True}),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert plan.union_control is not None and plan.union_control.guide == "pose"


async def test_union_requires_the_placement_own_issued_feature() -> None:
    model = await union_model()
    nodes, placed = placement(model, BUILD.replace("c" * 64, "b" * 64))
    with pytest.raises(PlanError, match="needs a renderer with"):
        plan_render(request(), [model], nodes, placed, default_model=None)


async def test_union_fits_half_grid_and_refuses_explicit_mismatch() -> None:
    model = await union_model()
    nodes, placed = placement(model)
    plan = plan_render(
        request(size=None, aspect_ratio="16:9"),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert plan.width % 128 == plan.height % 128 == 0
    with pytest.raises(PlanError, match="multiple of 128"):
        plan_render(
            request(size="1344x768"), [model], nodes, placed, default_model=None
        )


@pytest.mark.parametrize(
    "changes",
    [
        {"control_kind": "edges"},
        {"control_strength": 1.0},
        {"audio_conditioning": {"start_seconds": 0.0}},
        {
            "prompt_relay": {
                "segments": [
                    {"prompt": "first", "length": 1},
                    {"prompt": "second", "length": 1},
                ]
            }
        },
        {"generated_keyframe_interval": 24},
    ],
)
async def test_union_refuses_unrelated_workflow_controls(
    changes: dict[str, JsonValue],
) -> None:
    model = await union_model()
    nodes, placed = placement(model)
    with pytest.raises(PlanError):
        plan_render(request(**changes), [model], nodes, placed, default_model=None)


async def test_union_accepts_one_opening_anchor_and_rejects_a_last_anchor() -> None:
    model = await union_model()
    nodes, placed = placement(model)
    shot = request()
    opening = Reference(asset_sha256="b" * 64, role="first_frame")
    anchored = shot.model_copy(update={"references": (*shot.references, opening)})
    assert (
        plan_render(anchored, [model], nodes, placed, default_model=None).mode
        == "fl2va"
    )
    last = opening.model_copy(update={"role": "last_frame"})
    with pytest.raises(PlanError, match="optional opening image"):
        plan_render(
            shot.model_copy(update={"references": (*shot.references, last)}),
            [model],
            nodes,
            placed,
            default_model=None,
        )


async def test_union_form_controls_are_json_objects() -> None:
    observed: list[bytes] = []

    def respond(request: httpx.Request) -> httpx.Response:
        observed.append(request.content)
        return httpx.Response(200, json={"id": "job", "status": "queued"})

    async with httpx.AsyncClient(
        base_url="http://test", transport=httpx.MockTransport(respond)
    ) as client:
        await SkulkApi("http://test", client).create_video(
            {
                "prompt": "fox",
                "union_control": {"guide": "edges", "preprocessed": True},
            },
            [("control", ("guide.mp4", b"clip"))],
        )
    assert '"preprocessed": true' in observed[0].decode()
    assert "'preprocessed'" not in observed[0].decode()


@pytest.mark.parametrize(
    "values",
    [
        {"adapter_strength": 0},
        {"adapter_strength": 2.1},
        {"guide_strength": -0.1},
        {"guide_strength": 1.1},
        {"preprocessed": "yes"},
    ],
)
def test_union_strengths_and_prepared_flag_are_strict(
    values: dict[str, JsonValue],
) -> None:
    with pytest.raises(ValidationError):
        UnionControl.model_validate_json(json.dumps(values))


@pytest.mark.parametrize(
    "backend,torch", [("comfy-cuda", "2.14.0+cu130"), ("comfy-rocm", "2.14.0+rocm7.4")]
)
async def test_union_round_trip_uses_the_pinned_core_and_real_issued_build(
    backend: str, torch: str
) -> None:
    """Read real Core metadata, plan it, and validate the exact request back in Core."""
    card = await ModelCard.load_from_path(
        AsyncPath(FIXTURES / "Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    )
    assert card.video is not None
    video = card.video.model_copy(
        update={
            "companions": (
                *card.video.companions,
                VideoCompanionConfig(
                    kind=VideoCompanionKind.Lora,
                    name="union_control",
                    path="loras/union.safetensors",
                    strength=1.0,
                ),
            )
        }
    )
    card = card.model_copy(update={"video": video})
    metadata = VideoCapabilitySection.from_model_card(card)
    assert metadata is not None and metadata.union_control
    model = VideoModel.model_validate_json(
        json.dumps(
            {
                "id": str(card.model_id),
                "family": card.family,
                "video": metadata.model_dump(mode="json"),
            }
        )
    )
    wheel = next(
        item for item in published_extensions() if "union_control" in item.features
    )
    build = wheel.build_identity(f"comfy@{wheel.comfy_revision}/torch@{torch}")
    nodes, placed = placement(model, build)
    nodes = [node.model_copy(update={"backends": [backend]}) for node in nodes]
    placed = [item.model_copy(update={"backend": backend}) for item in placed]
    shot = request(union_control={"guide": "pose", "preprocessed": True})
    plan = plan_render(shot, [model], nodes, placed, default_model=None)
    wire = resolved_parameters(plan, shot)
    # Local asset digests are journal identities. The multipart route turns
    # the uploaded control part into a verified Core reference descriptor.
    wire.pop("references")
    wire.update(
        references=[
            VideoReferenceSpec(
                slot=0,
                kind="video",
                role="control",
                media_type="video/mp4",
                size_bytes=1,
                sha256="a" * 64,
            ).model_dump(mode="json")
        ],
        reference_bytes=1,
        total_input_chunks=1,
    )
    params = VideoGenerationTaskParams.model_validate_json(json.dumps(wire))
    params.validate_family(card.family, video)
    assert video_request_supported(card, params, backend, build)
    old = next(
        item for item in published_extensions() if "union_control" not in item.features
    )
    old_build = old.build_identity(f"comfy@{old.comfy_revision}/torch@{torch}")
    with pytest.raises(PlanError, match="renderer"):
        plan_render(
            shot,
            [model],
            nodes,
            [item.model_copy(update={"engine_build": old_build}) for item in placed],
            default_model=None,
        )
