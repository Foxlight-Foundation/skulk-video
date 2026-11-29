"""Older Core metadata and current issued features agree on render admission."""

import json

import pytest
from anyio import Path as AsyncPath
from skulk.api.types.api import VideoCapabilitySection
from skulk.provisioning.comfy_extension import published_extensions
from skulk.provisioning.mlx_video import PUBLISHED_WHEELS, MlxVideoWheel
from skulk.shared.models.model_cards import (
    ModelCard,
    VideoCompanionConfig,
    VideoCompanionKind,
)
from skulk.shared.models.video_support import video_request_supported
from skulk.shared.types.video import VideoGenerationTaskParams, VideoReferenceSpec

from foxlight_video_studio.contracts import Reference, RenderRequest
from foxlight_video_studio.planning import PlanError, plan_render, resolved_parameters
from foxlight_video_studio.skulk_api import VideoModel
from foxlight_video_studio.workflows import (
    AudioConditioning,
    Editing,
    PromptRelay,
    PromptSegment,
    legacy_native_features,
)
from tests.test_ltx import FIXTURES, ltx_model, placement


def without_feature_map(model: VideoModel) -> VideoModel:
    """Parse the historical wire shape rather than an explicitly empty map."""
    payload = model.model_dump(mode="json")
    payload["video"].pop("engine_feature_builds")
    return VideoModel.model_validate_json(json.dumps(payload))


@pytest.mark.parametrize("wheel", PUBLISHED_WHEELS)
def test_legacy_native_identities_match_core_issued_protocols(
    wheel: MlxVideoWheel,
) -> None:
    # Exercise the pinned Core descriptors without importing Core in the child.
    assert legacy_native_features(wheel.build_identity) == {
        "hq_two_stage",
        *wheel.features,
    }


@pytest.mark.parametrize(
    "shot",
    [
        RenderRequest(
            prompt="a fox",
            seconds=2,
            audio_conditioning=AudioConditioning(),
            references=(Reference(role="reference", asset_sha256="a" * 64),),
        ),
        RenderRequest(
            prompt="a fox",
            seconds=2,
            size="512x512",
            editing=Editing(operation="retake", start_seconds=0.0, end_seconds=1.0),
            references=(Reference(role="source", asset_sha256="a" * 64),),
        ),
        RenderRequest(
            prompt="a fox",
            seconds=2,
            size="512x512",
            editing=Editing(operation="extend"),
            references=(Reference(role="source", asset_sha256="a" * 64),),
        ),
        RenderRequest(
            prompt="a fox",
            seconds=2,
            prompt_relay=PromptRelay(
                segments=(
                    PromptSegment(prompt="walking", length=1),
                    PromptSegment(prompt="running", length=1),
                )
            ),
        ),
    ],
)
async def test_legacy_core_keeps_existing_native_workflows(
    shot: RenderRequest,
) -> None:
    current = await ltx_model()
    nodes, placed = placement(current)
    legacy = without_feature_map(current)
    plan_render(shot, [legacy], nodes, placed, default_model=None)
    # A new server explicitly withdrawing features must never use the fallback.
    explicit = legacy.model_copy(
        update={"video": legacy.video.model_copy(update={"engine_feature_builds": {}})}
    )
    with pytest.raises(PlanError, match="needs a renderer with"):
        plan_render(shot, [explicit], nodes, placed, default_model=None)
    for build in (
        None,
        "mlx_video@sha256:" + "f" * 64,
        PUBLISHED_WHEELS[-1].build_identity,
    ):
        with pytest.raises(PlanError, match="needs a renderer with"):
            plan_render(
                shot,
                [legacy],
                nodes,
                [
                    instance.model_copy(update={"engine_build": build})
                    for instance in placed
                ],
                default_model=None,
            )


async def test_legacy_hq_keeps_the_original_native_build() -> None:
    model = await ltx_model()
    # The old dev-card projection advertised HQ separately from distilled.
    payload = model.model_dump(mode="json")
    payload["video"].update(
        transformer_variant="dev",
        pipelines=["dev_two_stage", "hq_two_stage"],
        pipeline_modes={"dev_two_stage": ["t2va"], "hq_two_stage": ["t2va"]},
    )
    model = VideoModel.model_validate_json(json.dumps(payload))
    nodes, placed = placement(model)
    placed = [
        instance.model_copy(
            update={"engine_build": PUBLISHED_WHEELS[-1].build_identity}
        )
        for instance in placed
    ]
    plan = plan_render(
        RenderRequest(prompt="a fox", seconds=2, pipeline="hq_two_stage"),
        [without_feature_map(model)],
        nodes,
        placed,
        default_model=None,
    )
    assert plan.pipeline == "hq_two_stage"


@pytest.mark.parametrize("image", [False, True])
@pytest.mark.parametrize("backend", ["comfy-cuda", "comfy-rocm"])
async def test_dfr_renderer_selection_matches_core(image: bool, backend: str) -> None:
    card = await ModelCard.load_from_path(
        AsyncPath(FIXTURES / "Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    )
    assert card.video is not None
    card = card.model_copy(
        update={
            "video": card.video.model_copy(
                update={
                    "companions": (
                        *card.video.companions,
                        VideoCompanionConfig(
                            kind=VideoCompanionKind.Lora,
                            name="dfr_spatial",
                            path="loras/dfr.safetensors",
                        ),
                    )
                }
            )
        }
    )
    metadata = VideoCapabilitySection.from_model_card(card)
    assert metadata is not None
    model = VideoModel.model_validate_json(
        json.dumps(
            {
                "id": str(card.model_id),
                "family": card.family,
                "video": metadata.model_dump(mode="json"),
            }
        )
    )
    nodes, placed = placement(model)
    nodes = [node.model_copy(update={"backends": [backend]}) for node in nodes]
    shot = RenderRequest(
        prompt="a fox",
        seconds=2,
        pipeline="dfr",
        references=(Reference(role="first_frame", asset_sha256="a" * 64),)
        if image
        else (),
    )
    for wheel in published_extensions():
        torch = "2.14.0+cu130" if backend == "comfy-cuda" else "2.14.0+rocm7.4"
        build = wheel.build_identity(f"comfy@{wheel.comfy_revision}/torch@{torch}")
        instances = [
            instance.model_copy(update={"backend": backend, "engine_build": build})
            for instance in placed
        ]
        supported = image or "dfr" in wheel.features
        if not supported:
            with pytest.raises(PlanError, match="needs a renderer with"):
                plan_render(shot, [model], nodes, instances, default_model=None)
            continue
        plan = plan_render(shot, [model], nodes, instances, default_model=None)
        wire = resolved_parameters(plan, shot)
        wire.pop("references")
        if image:
            wire.update(
                references=[
                    VideoReferenceSpec(
                        slot=0,
                        kind="image",
                        role="first_frame",
                        media_type="image/png",
                        size_bytes=1,
                        sha256="a" * 64,
                    ).model_dump(mode="json")
                ],
                reference_bytes=1,
                total_input_chunks=1,
            )
        params = VideoGenerationTaskParams.model_validate_json(json.dumps(wire))
        assert video_request_supported(card, params, backend, build)
