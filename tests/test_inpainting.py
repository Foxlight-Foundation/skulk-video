"""Masked Studio plans must match the exact issued Core inpainting contract."""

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
from foxlight_video_studio.speed import exact_timing_key
from tests.test_guides import CLIP
from tests.test_ltx import FIXTURES
from tests.test_union import placement
from tests.test_video_studio import PNG


async def inpaint_model() -> tuple[ModelCard, VideoModel, str]:
    """Project a real selected adapter and the published engine through Core."""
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
                    name="inpaint",
                    path="inpaint.safetensors",
                    strength=1.0,
                ),
            )
        }
    )
    card = card.model_copy(update={"video": video})
    metadata = VideoCapabilitySection.from_model_card(card)
    assert metadata is not None and metadata.inpainting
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
        wheel for wheel in published_extensions() if "inpaint" in wheel.features
    )
    return (
        card,
        model,
        wheel.build_identity(f"comfy@{wheel.comfy_revision}/torch@2.14.0+cu130"),
    )


def request(**changes: JsonValue) -> RenderRequest:
    """An explicit larger canvas with complete structural source and mask."""
    return RenderRequest.model_validate_json(
        json.dumps(
            {
                "prompt": "a fox beside a tree",
                "seconds": 1,
                "size": "640x512",
                "inpainting": {"left": 64, "top": 64},
                "references": [
                    {"role": "source", "asset_sha256": "a" * 64},
                    {"role": "mask", "asset_sha256": "b" * 64},
                ],
                **changes,
            }
        )
    )


@pytest.mark.parametrize("backend", ["comfy-cuda", "comfy-rocm"])
async def test_inpaint_matches_real_core_without_a_hardware_allowlist(
    backend: str,
) -> None:
    card, model, build = await inpaint_model()
    nodes, placed = placement(model, build)
    nodes = [node.model_copy(update={"backends": [backend]}) for node in nodes]
    placed = [item.model_copy(update={"backend": backend}) for item in placed]
    shot = request()
    plan = plan_render(shot, [model], nodes, placed, default_model=None)
    assert (
        plan.pipeline,
        plan.mode,
        plan.sampling_stage_steps,
        plan.width,
        plan.height,
    ) == ("inpaint", "ref2va", (8, 2), 640, 512)
    assert card_engine(model, None).inpainting
    wire = resolved_parameters(plan, shot)
    wire.update(
        references=[
            VideoReferenceSpec(
                slot=0,
                kind="video",
                role="source",
                media_type="video/mp4",
                size_bytes=1,
                sha256="a" * 64,
            ).model_dump(mode="json"),
            VideoReferenceSpec(
                slot=1,
                kind="image",
                role="mask",
                media_type="image/png",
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
        wheel for wheel in published_extensions() if "inpaint" not in wheel.features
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
        {"size": None},
        {"size": "544x512"},
        {"size": "64x128"},
        {"size": "4160x512"},
        {"aspect_ratio": "4:3"},
        {"mode": "t2va"},
        {"pipeline": "distilled_two_stage"},
        {"inpainting": None, "pipeline": "inpaint"},
        {"inpainting": {"left": True}},
        {"inpainting": {"left": 640}},
        {"inpainting": {"width": 512}},
        {"references": []},
        {"union_control": {}},
        {"motion_tracks": {}},
        {"audio_conditioning": {}},
        {"editing": {"operation": "extend"}},
        {"decoder": "diffusion"},
        {"duration": "auto"},
        {"temporal_upscalings": 1},
        {"generated_keyframe_interval": 24},
        {"control_strength": 1},
        {"sampler": "euler"},
        {"steps": 9},
    ],
)
async def test_inpaint_refuses_mixed_or_incomplete_requests(
    changes: dict[str, JsonValue],
) -> None:
    _, model, build = await inpaint_model()
    nodes, placed = placement(model, build)
    with pytest.raises((PlanError, ValidationError)):
        plan_render(request(**changes), [model], nodes, placed, default_model=None)


def test_opening_never_changes_the_explicit_inpaint_canvas() -> None:
    shot = request()
    assert complete_from_keyframe(shot, lambda _: (2048, 1024)) == shot


def test_inpaint_positions_do_not_share_a_timing_key() -> None:
    first: dict[str, JsonValue] = {"inpainting": {"left": 0, "top": 0}}
    second: dict[str, JsonValue] = {"inpainting": {"left": 64, "top": 0}}
    assert exact_timing_key("engine", first) != exact_timing_key("engine", second)


@pytest.mark.parametrize("invalid_source", [False, True])
async def test_inpaint_adapter_sends_exact_controls_or_refuses_before_creation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, invalid_source: bool
) -> None:
    """A source's actual library type controls submission, not the named role."""
    _, model, build = await inpaint_model()
    nodes, placed = placement(model, build)

    async def catalog(_self: SkulkApi):
        return [model], nodes, placed

    monkeypatch.setattr(SkulkApi, "catalog_and_fleet", catalog)
    directory = tmp_path / "assets"
    library = AssetLibrary(directory)
    content = PNG if invalid_source else CLIP
    source = library.import_stream(io.BytesIO(content).read, len(content))
    mask = library.import_stream(io.BytesIO(PNG).read, len(PNG))
    shot = request().model_copy(
        update={
            "references": (
                Reference(role="source", asset_sha256=source),
                Reference(role="mask", asset_sha256=mask),
            )
        }
    )
    sent: list[bytes] = []

    def respond(request: httpx.Request) -> httpx.Response:
        sent.append(request.content)
        return httpx.Response(200, json={"id": "inpaint-job", "status": "queued"})

    async with httpx.AsyncClient(
        base_url="http://test", transport=httpx.MockTransport(respond)
    ) as client:
        adapter = SkulkRenderAdapter(
            SkulkApi("http://test", client),
            assets=directory,
            renders=tmp_path / "renders",
            default_model=None,
        )
        if invalid_source:
            with pytest.raises(RenderRefused, match="source media"):
                await adapter.submit("operation", shot.model_dump(mode="json"))
            assert not sent
        else:
            assert (
                await adapter.submit("operation", shot.model_dump(mode="json"))
                == "inpaint-job"
            )
            assert len(sent) == 1
            assert (
                b'name="source_video"' in sent[0]
                and b'name="mask"' in sent[0]
                and b'name="inpainting"' in sent[0]
            )
            assert b'"left": 64' in sent[0] and b'"top": 64' in sent[0]
            assert (
                b'name="control_strength"' not in sent[0]
                and b'name="control_start"' not in sent[0]
            )
