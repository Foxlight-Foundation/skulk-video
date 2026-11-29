"""LTX planning follows the accepted Core metadata without H3 substitutions."""

import copy
import hashlib
import json
from pathlib import Path
from typing import Literal

import httpx
import pytest
from anyio import Path as AsyncPath
from pydantic import JsonValue
from skulk.api.types.api import VideoCapabilitySection
from skulk.shared.models.model_cards import (
    ModelCard,
    VideoCompanionConfig,
    VideoCompanionKind,
)
from skulk.shared.types.common import CommandId
from skulk.shared.types.tasks import VideoGeneration
from skulk.shared.types.video import VideoGenerationTaskParams
from skulk.shared.types.worker.instances import InstanceId
from skulk.shared.types.worker.shards import PipelineShardMetadata

from foxlight_video_studio.contracts import Reference, RenderRequest, Timing
from foxlight_video_studio.planning import (
    PlanError,
    card_engine,
    plan_render,
    resolved_parameters,
)
from foxlight_video_studio.render import SkulkRenderAdapter
from foxlight_video_studio.skulk_api import FleetNode, PlacedModel, SkulkApi, VideoModel
from foxlight_video_studio.speed import TimingLog, exact_timing_key, learn
from foxlight_video_studio.workflows import (
    AudioConditioning,
    Editing,
    Guidance,
    PromptRelay,
    PromptSegment,
)
from tests.test_video_studio import CATALOG

FIXTURES = (
    Path(__file__).resolve().parents[1]
    / ".runtime/skulk/src/skulk/shared/tests/fixtures/model_cards"
)


async def ltx_model(name: str = "dgrauet--LTX-2.5-distilled-mlx-q4.toml") -> VideoModel:
    """Project a real candidate card through the exact pinned Core HTTP contract."""
    card = await ModelCard.load_from_path(AsyncPath(FIXTURES / name))
    video = VideoCapabilitySection.from_model_card(card)
    assert video is not None
    return VideoModel.model_validate_json(
        json.dumps(
            {
                "id": str(card.model_id),
                "family": card.family,
                "video": video.model_dump(mode="json"),
                "license": card.license.model_dump(mode="json")
                if card.license
                else None,
            }
        )
    )


def placement(model: VideoModel) -> tuple[list[FleetNode], list[PlacedModel]]:
    """An unqualified GPU host with exact installed-engine/card identity."""
    native = "mlx" in model.id.lower()
    lane = "mlx_video-metal" if native else "comfy-cuda"
    key = next(
        (
            key
            for key in model.video.engine_feature_builds
            if key.startswith("mlx_video@" if native else "comfy@")
        ),
        None,
    )
    build = (
        key
        if native or key is None
        else key.replace("/extension@", "/torch@2.14.0+cu130/extension@")
    )
    return [
        FleetNode(
            node_id="node",
            friendly_name="New GPU",
            backends=[lane],
            install_id="install",
        )
    ], [
        PlacedModel(
            model_id=model.id,
            node_ids=["node"],
            ready=True,
            backend=lane,
            engine_build=build,
            execution_identity="a" * 64,
        )
    ]


async def test_native_metadata_and_plan_omit_h3_defaults() -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    plan = plan_render(
        RenderRequest(prompt="a fox", seconds=2),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert (plan.family, plan.display_name, plan.lane) == (
        "ltx-2.5",
        "LTX-2.5",
        "mlx_video-metal",
    )
    assert (plan.pipeline, plan.decoder, plan.steps, plan.frames) == (
        "distilled_two_stage",
        "convolutional",
        8,
        49,
    )
    assert plan.sampler is None and plan.scheduler is None
    assert plan.adapter is None and plan.video_shift is None
    assert plan.estimated_seconds is None
    engine = card_engine(model, None)
    assert engine.sampling_stage_steps == (8, 3)
    assert engine.samplers == () and engine.min_short_edge == 128
    assert (
        engine.audio_conditioning and engine.prompt_relay and "retake" in engine.editing
    )


@pytest.mark.parametrize(
    "values",
    [
        {"sampler": "res_multistep"},
        {"sampler": "euler_ancestral"},
        {"scheduler": "simple"},
        {"video_shift": 6.0},
        {"lora": "turbo"},
        {"steps": 9},
        {"guidance": {"video_cfg": 3.0}},
        {"negative_prompt": "blur"},
        {"pipeline": "dfr"},
        {"decoder": "diffusion"},
        {"size": "96x128"},
        {"size": "64x128"},
        {"seconds": 21},
    ],
)
async def test_unavailable_or_h3_choices_are_refused(
    values: dict[str, JsonValue],
) -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    request = RenderRequest.model_validate_json(
        json.dumps({"prompt": "a fox", **values})
    )
    with pytest.raises(PlanError):
        plan_render(request, [model], nodes, placed, default_model=None)


async def test_advanced_workflows_and_mode_restrictions() -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    audio = RenderRequest(
        prompt="a fox",
        seconds=2,
        audio_conditioning=AudioConditioning(),
        references=(Reference(role="reference", asset_sha256="b" * 64),),
    )
    plan = plan_render(audio, [model], nodes, placed, default_model=None)
    assert plan.mode == "ref2va" and plan.audio_conditioning is not None
    editing = RenderRequest(
        prompt="a fox",
        seconds=2,
        size="512x512",
        editing=Editing(operation="retake", start_seconds=0.0, end_seconds=1.0),
        references=(Reference(role="source", asset_sha256="c" * 64),),
    )
    assert (
        plan_render(editing, [model], nodes, placed, default_model=None).pipeline
        == "retake"
    )
    relay = RenderRequest(
        prompt="a fox",
        prompt_relay=PromptRelay(
            segments=(
                PromptSegment(prompt="walking", length=1),
                PromptSegment(prompt="running", length=1),
            )
        ),
    )
    assert (
        plan_render(relay, [model], nodes, placed, default_model=None).prompt_relay
        is not None
    )
    with pytest.raises(PlanError, match="separate"):
        plan_render(
            audio.model_copy(update={"generated_keyframe_interval": 8}),
            [model],
            nodes,
            placed,
            default_model=None,
        )
    limited = model.model_copy(
        update={
            "video": model.video.model_copy(
                update={"pipeline_modes": {"distilled_two_stage": ["t2va"]}}
            )
        }
    )
    with pytest.raises(PlanError, match="is not offered for"):
        plan_render(audio, [limited], nodes, placed, default_model=None)


async def test_comfy_metadata_and_dev_guidance_are_family_specific() -> None:
    model = await ltx_model("Lightricks--LTX-2.5-dev-comfy-int8.toml")
    nodes, placed = placement(model)
    request = RenderRequest(
        prompt="a fox", negative_prompt="blur", guidance=Guidance(video_cfg=4.0)
    )
    plan = plan_render(request, [model], nodes, placed, default_model=None)
    assert plan.pipeline == "dev_two_stage" and plan.guidance == request.guidance
    assert plan.sampler is None and plan.scheduler is None
    with pytest.raises(PlanError, match="LTX workflow"):
        models = [
            VideoModel.model_validate(entry) for entry in CATALOG if entry["video"]
        ]
        plan_render(request, models, [], [], default_model=None)


async def test_ltx_learning_requires_exact_execution_and_never_uses_h3_scaling() -> (
    None
):
    model = await ltx_model()
    nodes, placed = placement(model)
    request = RenderRequest(prompt="a fox", seconds=2)
    base = plan_render(request, [model], nodes, placed, default_model=None)
    key = exact_timing_key("a" * 64, resolved_parameters(base, request))
    timing = Timing(
        job_id="job",
        host_key="install",
        host="New GPU",
        model=model.id,
        width=512,
        height=512,
        frames=49,
        steps=11,
        passes=11,
        sampling_seconds=80.0,
        total_seconds=98.0,
        finished_at=1,
        execution_key=key,
    )
    learned = plan_render(
        request, [model], nodes, placed, default_model=None, timings=[timing]
    )
    assert learned.estimated_seconds == 98.0 and learned.plan_digest == base.plan_digest
    assert learn([timing], "install", model.id) is None
    assert (
        plan_render(
            request.model_copy(update={"size": "512x576"}),
            [model],
            nodes,
            placed,
            default_model=None,
            timings=[timing],
        ).estimated_seconds
        is None
    )
    changed = [placed[0].model_copy(update={"execution_identity": "d" * 64})]
    assert (
        plan_render(
            request, [model], nodes, changed, default_model=None, timings=[timing]
        ).estimated_seconds
        is None
    )


async def test_task_binding_changes_with_card_build_or_host_and_never_guesses() -> None:
    state: dict[str, JsonValue] = {
        "nodeIdentities": {
            "n": {"friendlyName": "New GPU", "nodeInstallId": "install"}
        },
        "nodeResources": {
            "n": {
                "backends": ["mlx_video-metal"],
                "engineBuilds": {"mlx_video": "build-a"},
            }
        },
        "instances": {
            "i": {
                "MlxRingInstance": {
                    "shardAssignments": {
                        "modelId": "ltx",
                        "nodeToRunner": {"n": "r"},
                        "runnerToShard": {
                            "r": {
                                "PipelineShardMetadata": {
                                    "modelCard": {
                                        "model_id": "ltx",
                                        "sourceRevision": "one",
                                    },
                                    "resolvedBackend": "mlx_video-metal",
                                }
                            }
                        },
                    }
                }
            }
        },
        "tasks": {
            "t": {
                "VideoGeneration": {
                    "commandId": "job",
                    "instanceId": "i",
                    "taskParams": {"model": "ltx", "pipeline": "distilled_two_stage"},
                }
            }
        },
        "runners": {"r": {"RunnerReady": {}}},
    }
    async with httpx.AsyncClient(
        base_url="http://test",
        transport=httpx.MockTransport(lambda _request: httpx.Response(200, json=state)),
    ) as client:
        api = SkulkApi("http://test", client)
        first = await api.video_execution("job")
        assert first is not None
        _, placed = await api.fleet()
        assert placed[0].execution_identity == first.identity
        changed = copy.deepcopy(state)
        state["nodeResources"] = {"n": {"engineBuilds": {"mlx_video": "build-b"}}}
        second = await api.video_execution("job")
        assert second is not None and second.identity != first.identity
        state.clear()
        state.update(changed)
        state["tasks"] = {}
        assert await api.video_execution("job") is None


async def test_actual_core_wire_serialization_matches_planned_timing_key() -> None:
    """Use the accepted Core serializer for task and shard aliases."""
    model = await ltx_model()
    card = await ModelCard.load_from_path(
        AsyncPath(FIXTURES / "dgrauet--LTX-2.5-distilled-mlx-q4.toml")
    )
    nodes, placed = placement(model)
    request = RenderRequest(prompt="a fox", seconds=2)
    plan = plan_render(request, [model], nodes, placed, default_model=None)
    parameters = resolved_parameters(plan, request)
    task = VideoGeneration(
        command_id=CommandId("job"),
        instance_id=InstanceId("i"),
        task_params=VideoGenerationTaskParams.model_validate_json(
            json.dumps(parameters)
        ),
    )
    shard = PipelineShardMetadata(
        model_card=card,
        device_rank=0,
        world_size=1,
        start_layer=0,
        end_layer=48,
        n_layers=48,
        resolved_backend="mlx_video-metal",
        resolved_engine_build="build",
    )
    state: dict[str, JsonValue] = {
        "nodeIdentities": {
            "n": {"friendlyName": "New GPU", "nodeInstallId": "install"}
        },
        "nodeResources": {
            "n": {
                "backends": ["mlx_video-metal"],
                "engineBuilds": {"mlx_video": "build"},
            }
        },
        "instances": {
            "i": {
                "MlxRingInstance": {
                    "shardAssignments": {
                        "modelId": model.id,
                        "nodeToRunner": {"n": "r"},
                        "runnerToShard": {
                            "r": shard.model_dump(mode="json", by_alias=True)
                        },
                    }
                }
            }
        },
        "tasks": {"t": task.model_dump(mode="json", by_alias=True)},
        "runners": {"r": {"RunnerReady": {}}},
    }
    async with httpx.AsyncClient(
        base_url="http://test",
        transport=httpx.MockTransport(lambda _request: httpx.Response(200, json=state)),
    ) as client:
        api = SkulkApi("http://test", client)
        execution = await api.video_execution("job")
        assert execution is not None
        _, placements = await api.fleet()
        assert execution.identity == placements[0].execution_identity
        assert exact_timing_key(
            execution.identity, execution.parameters
        ) == exact_timing_key(execution.identity, parameters)


async def test_multipart_workflow_objects_are_real_json() -> None:
    """Audio/editing form requests must carry JSON objects rather than Python reprs."""
    observed: list[bytes] = []

    def respond(request: httpx.Request) -> httpx.Response:
        observed.append(request.content)
        return httpx.Response(200, json={"id": "job", "status": "queued"})

    async with httpx.AsyncClient(
        base_url="http://test", transport=httpx.MockTransport(respond)
    ) as client:
        api = SkulkApi("http://test", client)
        await api.create_video(
            {
                "prompt": "a fox",
                "audio_conditioning": {"start_seconds": 1.0},
                "editing": {"operation": "retake", "regenerate_audio": False},
            },
            [("reference", ("source.wav", b"audio"))],
        )
    body = observed[0].decode()
    assert '{"start_seconds": 1.0}' in body
    assert '"regenerate_audio": false' in body
    assert "'start_seconds'" not in body


@pytest.mark.parametrize(
    "observed, moved, cached",
    [
        (True, False, False),
        (True, True, False),
        (False, False, False),
        (True, False, True),
    ],
)
async def test_collection_learns_only_observed_unchanged_execution(
    tmp_path: Path, observed: bool, moved: bool, cached: bool
) -> None:
    """Collect output even when execution attribution is missing or ambiguous.

    A same-seed rerun that ComfyUI answers from its cache samples nothing;
    its clip is collected but its time teaches nothing.
    """
    clip = b"verified clip"
    parameters: dict[str, JsonValue] = {
        "model": "ltx",
        "mode": "t2va",
        "seconds": 2,
        "size": "512x512",
        "steps": 8,
        "audio": True,
        "duration": "fixed",
        "pipeline": "distilled_two_stage",
        "decoder": "convolutional",
        "references": [],
    }
    build = "one"
    completed = not observed

    def respond(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(
                200,
                json={
                    "nodeIdentities": {
                        "n": {"friendlyName": "New GPU", "nodeInstallId": "install"}
                    },
                    "nodeResources": {"n": {"engineBuilds": {"mlx_video": build}}},
                    "instances": {
                        "i": {
                            "MlxRingInstance": {
                                "shardAssignments": {
                                    "modelId": "ltx",
                                    "nodeToRunner": {"n": "r"},
                                    "runnerToShard": {
                                        "r": {
                                            "PipelineShardMetadata": {
                                                "modelCard": {"modelId": "ltx"},
                                                "resolvedBackend": "mlx_video-metal",
                                            }
                                        }
                                    },
                                }
                            }
                        }
                    },
                    "tasks": {
                        "t": {
                            "VideoGeneration": {
                                "commandId": "job",
                                "instanceId": "i",
                                "taskParams": parameters,
                            }
                        }
                    },
                },
            )
        if request.url.path.endswith("/content"):
            return httpx.Response(200, content=clip)
        return httpx.Response(
            200,
            json={
                "id": "job",
                "model": "ltx",
                "status": "completed" if completed else "in_progress",
                "output": {
                    "sha256": hashlib.sha256(clip).hexdigest(),
                    "size_bytes": len(clip),
                    "width": 512,
                    "height": 512,
                    "frame_count": 49,
                    "fps": 24,
                    "seconds": 49 / 24,
                },
                "stats": {
                    "steps": 11,
                    "seconds_per_step": 0.0 if cached else 7.0,
                    "total_generation_time": 1.5 if cached else 98.0,
                    "engine": {
                        "pipeline": "distilled_two_stage",
                        "decoder": "convolutional",
                        "sampler": "euler_ancestral",
                    },
                },
            },
        )

    async with httpx.AsyncClient(
        base_url="http://test", transport=httpx.MockTransport(respond)
    ) as client:
        timings = TimingLog(tmp_path / "timings.json")
        adapter = SkulkRenderAdapter(
            SkulkApi("http://test", client),
            assets=tmp_path / "assets",
            renders=tmp_path / "renders",
            default_model=None,
            timings=timings,
        )
        if observed:
            assert (await adapter.observe("job"))[0] == "running"
            if moved:
                build = "two"
                assert (await adapter.observe("job"))[0] == "running"
            completed = True
        result = await adapter.observe("job")
        assert result[0] == "succeeded"
        assert (tmp_path / "renders/job.mp4").read_bytes() == clip
        assert len(timings.timings()) == (
            1 if observed and not moved and not cached else 0
        )
        if timings.timings():
            assert timings.timings()[0].execution_key is not None
            assert timings.timings()[0].steps == 11


@pytest.mark.parametrize("temporal", [0, 1])
async def test_dfr_plan_preserves_endpoints_and_binds_the_temporal_pass(
    temporal: Literal[0, 1],
) -> None:
    model = await ltx_model("Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    model = model.model_copy(
        update={
            "video": model.video.model_copy(
                update={
                    "pipelines": ["distilled_two_stage", "dfr"],
                    "pipeline_modes": {
                        "distilled_two_stage": ["t2va", "fl2va"],
                        "dfr": ["t2va", "fl2va"],
                    },
                    "temporal_upscaling": True,
                    "temporal_upscaling_modes": ["t2va", "fl2va"],
                }
            )
        }
    )
    nodes, placed = placement(model)
    request = RenderRequest(
        prompt="A fox", seconds=2, pipeline="dfr", temporal_upscalings=temporal
    )
    plan = plan_render(request, [model], nodes, placed, default_model=None)
    assert (plan.frames - 1) / plan.fps == 2
    assert (plan.frames, plan.fps) == ((49, 24) if temporal == 0 else (97, 48))
    assert plan.sampling_stage_steps == ((8, 3) if temporal == 0 else (8, 3, 4))
    assert plan.generated_keyframe_interval == 24
    parameters = resolved_parameters(plan, request)
    assert parameters.get("temporal_upscalings") == (1 if temporal else None)
    assert parameters["seconds"] == 2
    assert card_engine(model, None).temporal_upscaling
    identity = "a" * 64
    assert exact_timing_key(identity, parameters) != exact_timing_key(
        identity, {**parameters, "temporal_upscalings": 1 - temporal}
    )


async def test_keyframes_under_temporal_x2_land_on_the_base_grid() -> None:
    model = await ltx_model("Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    model = model.model_copy(
        update={
            "video": model.video.model_copy(
                update={
                    "pipelines": ["distilled_two_stage", "dfr"],
                    "pipeline_modes": {
                        "distilled_two_stage": ["t2va", "fl2va"],
                        "dfr": ["t2va", "fl2va"],
                    },
                    "temporal_upscaling": True,
                    "temporal_upscaling_modes": ["t2va", "fl2va"],
                }
            )
        }
    )
    nodes, placed = placement(model)

    def request(at_seconds: float) -> RenderRequest:
        return RenderRequest(
            prompt="A fox",
            seconds=2,
            pipeline="dfr",
            temporal_upscalings=1,
            references=(
                Reference(role="first_frame", asset_sha256="a" * 64),
                Reference(
                    role="keyframe", asset_sha256="b" * 64, at_seconds=at_seconds
                ),
                Reference(role="last_frame", asset_sha256="c" * 64),
            ),
        )

    # The base stage samples 49 frames at 24 fps; a keyframe at 2 s is its
    # last frame, where the last-frame picture already sits, although the
    # doubled timeline has 97.
    with pytest.raises(PlanError, match="same frame"):
        plan_render(request(2.0), [model], nodes, placed, default_model=None)
    plan = plan_render(request(1.0), [model], nodes, placed, default_model=None)
    assert (plan.frames, plan.fps) == (97, 48)


async def test_dfr_temporal_controls_require_advertised_assets() -> None:
    model = await ltx_model("Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    nodes, placed = placement(model)
    with pytest.raises(PlanError, match="temporal upscaling"):
        plan_render(
            RenderRequest(prompt="A fox", seconds=2, temporal_upscalings=1),
            [model],
            nodes,
            placed,
            default_model=None,
        )


@pytest.mark.parametrize("value", [True, 1.0, "1"])
def test_dfr_temporal_pass_count_is_strict(value: object) -> None:
    with pytest.raises(ValueError, match="temporal_upscalings"):
        RenderRequest.model_validate({"prompt": "A fox", "temporal_upscalings": value})


async def test_dfr_temporal_capability_does_not_cross_modes() -> None:
    model = await ltx_model("Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    model = model.model_copy(
        update={
            "video": model.video.model_copy(
                update={
                    "pipelines": ["dfr"],
                    "pipeline_modes": {"dfr": ["t2va", "fl2va"]},
                    "temporal_upscaling": True,
                    "temporal_upscaling_modes": ["fl2va"],
                }
            )
        }
    )
    nodes, placed = placement(model)
    with pytest.raises(PlanError, match="temporal upscaling"):
        plan_render(
            RenderRequest(
                prompt="A fox", seconds=2, pipeline="dfr", temporal_upscalings=1
            ),
            [model],
            nodes,
            placed,
            default_model=None,
        )


async def test_dfr_does_not_accept_the_baseline_ancestral_sampler() -> None:
    model = await ltx_model("Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    model = model.model_copy(
        update={
            "video": model.video.model_copy(
                update={
                    "pipelines": ["dfr"],
                    "pipeline_modes": {"dfr": ["t2va", "fl2va"]},
                }
            )
        }
    )
    nodes, placed = placement(model)
    with pytest.raises(PlanError, match="fixed Euler"):
        plan_render(
            RenderRequest(
                prompt="A fox", seconds=2, pipeline="dfr", sampler="euler_ancestral"
            ),
            [model],
            nodes,
            placed,
            default_model=None,
        )


@pytest.mark.parametrize("temporal", [0, 1])
async def test_dfr_cross_stack_metadata_and_request_round_trip(
    temporal: Literal[0, 1],
) -> None:
    """Exercise the pinned Core metadata and validator, without claiming a render."""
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
                    name="dfr_spatial",
                    path="loras/contract-test-dfr.safetensors",
                ),
                VideoCompanionConfig(
                    kind=VideoCompanionKind.LatentUpscaler,
                    name="temporal_x2",
                    path="latent_upscale_models/contract-test-temporal.safetensors",
                ),
            )
        }
    )
    card = card.model_copy(update={"video": video})
    metadata = VideoCapabilitySection.from_model_card(card)
    assert metadata is not None and metadata.temporal_upscaling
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
    request = RenderRequest(
        prompt="A fox",
        seconds=2,
        pipeline="dfr",
        temporal_upscalings=temporal,
        sampler="euler",
    )
    plan = plan_render(request, [model], nodes, placed, default_model=None)
    wire = resolved_parameters(plan, request)
    params = VideoGenerationTaskParams.model_validate_json(json.dumps(wire))
    params.validate_family(card.family, video)
    assert params.pipeline == "dfr" and params.temporal_upscalings == temporal
    # Family-fixed sampling is selected by the pipeline.
    assert params.sampler is None
    assert (plan.frames - 1) / plan.fps == 2
    assert exact_timing_key("a" * 64, wire) == exact_timing_key(
        "a" * 64, {**wire, "temporal_upscalings": temporal}
    )


async def test_hq_matches_the_placed_build_and_core_workflow_defaults(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A newer node runtime cannot upgrade an old placement's feature contract."""
    from skulk.provisioning import comfy_extension
    from skulk.worker.runner.comfy.graph import plan_comfy_render

    wheel = comfy_extension.ComfyExtensionWheel(
        filename="skulk_comfy_ltx-0.1.0-py3-none-any.whl",
        sha256="a" * 64,
        payload_sha256="b" * 64,
        size_bytes=1000,
        features=("res2s",),
        comfy_revision=comfy_extension.COMFY_PIN,
        ltx_revision=comfy_extension.LTX_REFERENCE_REVISION,
    )
    monkeypatch.setattr(comfy_extension, "PUBLISHED_EXTENSIONS", (wheel,))
    base = f"comfy@{wheel.comfy_revision}/torch@2.14.0+cu130"
    build = wheel.build_identity(base)
    name = "Lightricks--LTX-2.5-dev-comfy-int8.toml"
    model = await ltx_model(name)
    nodes = [
        FleetNode(
            node_id="old",
            friendly_name="Older placement",
            backends=["comfy-cuda"],
            engine_builds={"comfy-cuda": build},
        ),
        FleetNode(
            node_id="new",
            friendly_name="Untested GPU with updated renderer",
            backends=["comfy-cuda"],
            engine_builds={"comfy-cuda": build},
        ),
    ]
    old = PlacedModel(
        model_id=model.id,
        node_ids=["old"],
        ready=True,
        backend="comfy-cuda",
        engine_build=base,
        execution_identity="c" * 64,
    )
    request = RenderRequest(prompt="a fox", seconds=2, pipeline="hq_two_stage")
    with pytest.raises(PlanError, match="needs a renderer with"):
        plan_render(request, [model], nodes, [old], default_model=None)
    new = old.model_copy(
        update={
            "node_ids": ["new"],
            "engine_build": build,
            "execution_identity": "d" * 64,
        }
    )
    plan = plan_render(request, [model], nodes, [old, new], default_model=None)
    assert plan.render_host == "Untested GPU with updated renderer"
    assert plan.steps == 15 and plan.sampling_stage_steps == (15, 3)
    assert plan.guidance is not None and plan.guidance.modality_scale == 3.0
    assert plan.sampler is None
    params = VideoGenerationTaskParams.model_validate_json(
        json.dumps(resolved_parameters(plan, request))
    )
    card = await ModelCard.load_from_path(AsyncPath(FIXTURES / name))
    render = plan_comfy_render(params, card, engine_build=build)
    assert render.steps == 18 and render.guidance is not None
    assert render.guidance.modality_scale == plan.guidance.modality_scale
    with pytest.raises(PlanError, match="fixed Res2s"):
        plan_render(
            request.model_copy(update={"sampler": "euler"}),
            [model],
            nodes,
            [new],
            default_model=None,
        )


async def test_fleet_retains_the_instance_stamp_after_a_node_upgrade() -> None:
    """Placement features and timing keep their actual build when inventory changes."""
    build = "mlx_video@sha256:" + "a" * 64
    state: dict[str, JsonValue] = {
        "nodeIdentities": {"n": {"friendlyName": "GPU", "nodeInstallId": "install"}},
        "nodeResources": {
            "n": {
                "backends": ["mlx_video-metal"],
                "engineBuilds": {"mlx_video-metal": build},
            }
        },
        "instances": {
            "i": {
                "MlxRingInstance": {
                    "shardAssignments": {
                        "modelId": "ltx",
                        "nodeToRunner": {"n": "r"},
                        "runnerToShard": {
                            "r": {
                                "PipelineShardMetadata": {
                                    "modelCard": {"model_id": "ltx"},
                                    "resolvedBackend": "mlx_video-metal",
                                    "resolvedEngineBuild": build,
                                }
                            }
                        },
                    }
                }
            }
        },
        "runners": {"r": {"RunnerReady": {}}},
    }
    async with httpx.AsyncClient(
        base_url="http://test",
        transport=httpx.MockTransport(lambda _request: httpx.Response(200, json=state)),
    ) as client:
        api = SkulkApi("http://test", client)
        _, before = await api.fleet()
        state["nodeResources"] = {
            "n": {
                "backends": ["mlx_video-metal"],
                "engineBuilds": {"mlx_video-metal": "mlx_video@sha256:" + "b" * 64},
            }
        }
        _, after = await api.fleet()
    assert before[0].execution_identity is not None
    assert before[0].engine_build == after[0].engine_build == build
    assert before[0].execution_identity == after[0].execution_identity
