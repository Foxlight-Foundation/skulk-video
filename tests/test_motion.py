"""Motion plans bind real issued builds and separately verified trajectory media."""

import hashlib
import io
import json
from pathlib import Path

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

from foxlight_video_studio.assets import AssetLibrary
from foxlight_video_studio.contracts import Reference, RenderRequest
from foxlight_video_studio.planning import (
    PlanError,
    card_engine,
    complete_from_keyframe,
    plan_render,
    resolved_parameters,
)
from foxlight_video_studio.render import RenderRefused, SkulkRenderAdapter
from foxlight_video_studio.skulk_api import SkulkApi, VideoModel
from tests.test_ltx import FIXTURES
from tests.test_motion_data import encoded
from tests.test_union import placement
from tests.test_video_studio import PNG


async def motion_model() -> tuple[ModelCard, VideoModel, str]:
    """Use the reviewed Core pin's real card projection and issued Motion wheel."""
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
                    name="motion_tracks",
                    path="loras/motion.safetensors",
                    strength=1.0,
                ),
            )
        }
    )
    card = card.model_copy(update={"video": video})
    metadata = VideoCapabilitySection.from_model_card(card)
    assert metadata is not None and metadata.motion_tracks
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
        wheel for wheel in published_extensions() if "motion_tracks" in wheel.features
    )
    build = wheel.build_identity(f"comfy@{wheel.comfy_revision}/torch@2.14.0+cu130")
    return card, model, build


def request(**changes: JsonValue) -> RenderRequest:
    """One opening image, one data attachment and strengths, without raw paths."""
    return RenderRequest.model_validate_json(
        json.dumps(
            {
                "prompt": "a fox",
                "seconds": 1,
                "size": "512x384",
                "motion_tracks": {"adapter_strength": 0.5, "guide_strength": 0.7},
                "references": [
                    {"role": "first_frame", "asset_sha256": "a" * 64},
                    {"role": "motion_tracks", "asset_sha256": "b" * 64},
                ],
                **changes,
            }
        )
    )


@pytest.mark.parametrize("backend", ["comfy-cuda", "comfy-rocm"])
async def test_motion_round_trip_matches_the_real_core_offer(backend: str) -> None:
    card, model, build = await motion_model()
    if backend == "comfy-rocm":
        build = build.replace("2.14.0+cu130", "2.14.0+rocm7.4")
    nodes, placed = placement(model, build)
    nodes = [node.model_copy(update={"backends": [backend]}) for node in nodes]
    placed = [item.model_copy(update={"backend": backend}) for item in placed]
    shot = request()
    plan = plan_render(shot, [model], nodes, placed, default_model=None)
    assert (plan.pipeline, plan.steps, plan.sampling_stage_steps, plan.mode) == (
        "motion_tracks",
        8,
        (8,),
        "fl2va",
    )
    assert card_engine(model, None).motion_tracks
    wire = resolved_parameters(plan, shot)
    wire.update(
        references=[
            VideoReferenceSpec(
                slot=0,
                kind="image",
                role="first_frame",
                media_type="image/png",
                size_bytes=1,
                sha256="a" * 64,
            ).model_dump(mode="json"),
            VideoReferenceSpec(
                slot=1,
                kind="data",
                role="motion_tracks",
                media_type="application/json",
                size_bytes=1,
                sha256="b" * 64,
            ).model_dump(mode="json"),
        ],
        reference_bytes=2,
        total_input_chunks=2,
    )
    params = VideoGenerationTaskParams.model_validate_json(json.dumps(wire))
    assert card.video is not None
    params.validate_family(card.family, card.video)
    assert video_request_supported(card, params, backend, build)
    old = next(
        wheel
        for wheel in published_extensions()
        if "motion_tracks" not in wheel.features
    )
    old_build = old.build_identity(f"comfy@{old.comfy_revision}/torch@2.14.0+cu130")
    with pytest.raises(PlanError, match="needs a renderer with"):
        plan_render(
            shot,
            [model],
            nodes,
            [item.model_copy(update={"engine_build": old_build}) for item in placed],
            default_model=None,
        )


@pytest.mark.parametrize(
    "changes",
    [
        {"union_control": {}},
        {"duration": "auto"},
        {"pipeline": "distilled_two_stage"},
        {"control_strength": 2},
        {"temporal_upscalings": 1},
        {"generated_keyframe_interval": 24},
        {"steps": 9},
        {"seconds": 20},
        {"size": "4096x128"},
    ],
)
async def test_motion_refuses_mixed_controls_and_unbounded_allocations(
    changes: dict[str, JsonValue],
) -> None:
    _, model, build = await motion_model()
    nodes, placed = placement(model, build)
    with pytest.raises((PlanError, ValidationError)):
        plan_render(request(**changes), [model], nodes, placed, default_model=None)


def test_motion_default_canvas_does_not_depend_on_worker_only_image_geometry() -> None:
    shot = request(size=None)
    assert complete_from_keyframe(shot, lambda _: (4096, 128)) == shot
    with pytest.raises(ValidationError):
        request(motion_tracks={"tracks": [{"x": 0.5, "y": 0.5}]})


@pytest.mark.parametrize("valid_timeline", [True, False])
async def test_motion_adapter_validates_media_before_creating_a_job(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, valid_timeline: bool
) -> None:
    _, model, build = await motion_model()
    nodes, placed = placement(model, build)

    async def catalog(_self: SkulkApi):
        return [model], nodes, placed

    monkeypatch.setattr(SkulkApi, "catalog_and_fleet", catalog)
    directory = tmp_path / "assets"
    library = AssetLibrary(directory)
    opening = library.import_stream(io.BytesIO(PNG).read, len(PNG))
    paths = (
        encoded(frame_count=25, tracks=[[{"x": 0.5, "y": 0.5}] * 25])
        if valid_timeline
        else encoded()
    )
    digest = library.import_stream(io.BytesIO(paths).read, len(paths))
    shot = request().model_copy(
        update={
            "references": (
                Reference(role="first_frame", asset_sha256=opening),
                Reference(role="motion_tracks", asset_sha256=digest),
            )
        }
    )
    sent: list[bytes] = []

    def respond(request: httpx.Request) -> httpx.Response:
        sent.append(request.content)
        return httpx.Response(200, json={"id": "motion-job", "status": "queued"})

    async with httpx.AsyncClient(
        base_url="http://test", transport=httpx.MockTransport(respond)
    ) as client:
        adapter = SkulkRenderAdapter(
            SkulkApi("http://test", client),
            assets=directory,
            renders=tmp_path / "renders",
            default_model=None,
        )
        if valid_timeline:
            assert (
                await adapter.submit("operation", shot.model_dump(mode="json"))
                == "motion-job"
            )
            assert len(sent) == 1
            assert (
                b'name="motion_track_data"' in sent[0]
                and b"Content-Type: application/json" in sent[0]
            )
            assert paths in sent[0] and hashlib.sha256(paths).hexdigest() == digest
        else:
            # The re-plan at submission refuses paths that miss the length,
            # before anything is sent.
            with pytest.raises(RenderRefused, match="motion paths cover 9 frames"):
                await adapter.submit("operation", shot.model_dump(mode="json"))
            assert not sent


@pytest.mark.parametrize(
    ("ratio", "budget", "expected"),
    [
        ("4:3", None, (704, 512)),
        ("3:4", None, (512, 704)),
        ("4:3", 262144, (576, 448)),
    ],
)
async def test_motion_fits_aspect_ratio_on_the_core_workflow_grid(
    ratio: str, budget: int | None, expected: tuple[int, int]
) -> None:
    """Ordinary ratio choices must resolve before the 64-grid admission check."""
    from skulk.shared.types.motion_geometry import resolve_motion_canvas

    _, model, build = await motion_model()
    model = model.model_copy(
        update={
            "video": model.video.model_copy(
                update={
                    "default_short_edge": 512,
                    "canvas_multiple": 32,
                    "max_pixels": budget,
                }
            )
        }
    )
    nodes, placed = placement(model, build)
    plan = plan_render(
        request(size=None, aspect_ratio=ratio),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert (plan.width, plan.height) == expected
    assert (plan.width, plan.height) == resolve_motion_canvas(None, 512, ratio, budget)
