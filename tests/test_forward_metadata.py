"""Catalog evolution must preserve older workflows without widening requests."""

import json

import httpx
import pytest
from pydantic import ValidationError

from foxlight_video_studio.contracts import RenderRequest
from foxlight_video_studio.planning import card_engine, plan_render
from foxlight_video_studio.skulk_api import Job, SkulkApi, VideoModel
from tests.test_ltx import ltx_model, placement


async def test_new_workflows_do_not_disable_existing_catalog_and_plans() -> None:
    """Exercise the real HTTP parser, capability projection and older planner."""
    original = await ltx_model()
    payload = original.model_dump(mode="json")
    video = payload["video"]
    video["pipelines"].extend([f"future_workflow_{index}" for index in range(8)])
    video["pipeline_modes"]["future_workflow_0"] = ["future_mode"]
    video["pipeline_defaults"]["future_workflow_0"] = {
        "new_sampler": {"schedule": [1, 0.5, 0]},
        "unfamiliar": True,
    }
    video["decoders"].append("future_decoder")
    video["decoder_modes"]["future_decoder"] = ["future_mode"]

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v1/models"
        return httpx.Response(200, json={"data": [payload]})

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    try:
        models = await api.video_models()
    finally:
        await api.close()
    assert len(models) == 1
    model = models[0]
    assert (
        model.video.pipeline_defaults["future_workflow_0"]
        == video["pipeline_defaults"]["future_workflow_0"]
    )
    engine = card_engine(model, None)
    assert engine.pipelines == card_engine(original, None).pipelines
    assert engine.decoders == card_engine(original, None).decoders
    assert "future_workflow_0" not in engine.pipeline_defaults
    assert "future_workflow_0" not in engine.pipeline_modes
    assert "future_decoder" not in engine.decoder_modes
    nodes, placed = placement(model)
    plan = plan_render(
        RenderRequest(prompt="a fox", seconds=2),
        models,
        nodes,
        placed,
        default_model=None,
    )
    assert plan.pipeline == "distilled_two_stage"
    with pytest.raises(ValidationError):
        RenderRequest.model_validate_json(
            '{"prompt":"a fox","pipeline":"future_workflow_0"}'
        )


async def test_known_defaults_keep_strict_validation() -> None:
    """Opaque future defaults must not loosen an implemented workflow's schema."""
    payload = (await ltx_model()).model_dump(mode="json")
    payload["video"]["pipeline_defaults"]["distilled_two_stage"] = {
        "base_steps": 0,
        "sampler": "euler",
        "sampling_stage_steps": [8, 3],
    }
    with pytest.raises(ValidationError):
        VideoModel.model_validate_json(json.dumps(payload))


async def test_future_workflow_metadata_remains_bounded() -> None:
    """Unknown vocabulary still obeys the catalog's name and entry budgets."""
    payload = (await ltx_model()).model_dump(mode="json")
    payload["video"]["pipelines"] = [f"workflow_{index}" for index in range(33)]
    with pytest.raises(ValidationError):
        VideoModel.model_validate_json(json.dumps(payload))
    payload["video"]["pipelines"] = ["x" * 65]
    with pytest.raises(ValidationError):
        VideoModel.model_validate_json(json.dumps(payload))


def test_completed_job_keeps_unfamiliar_engine_names_readable() -> None:
    """History can describe newer execution facts without accepting a new request."""
    job = Job.model_validate_json(
        '{"id":"completed","status":"completed","stats":{"engine":'
        '{"pipeline":"future_workflow","decoder":"future_decoder"}}}'
    )
    assert job.stats is not None and job.stats.engine is not None
    assert job.stats.engine.pipeline == "future_workflow"
    assert job.stats.engine.decoder == "future_decoder"
