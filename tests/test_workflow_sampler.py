"""A workflow that publishes its own sampler is planned with that sampler only."""

import pytest

from foxlight_video_studio.contracts import Reference, RenderRequest
from foxlight_video_studio.planning import PlanError, plan_render
from foxlight_video_studio.workflows import Editing
from tests.test_ltx import ltx_model, placement


async def test_a_sampler_the_workflow_does_not_use_is_refused_even_if_listed() -> None:
    model = await ltx_model()
    # The card lists both samplers; the retake workflow publishes Euler.
    model = model.model_copy(
        update={
            "video": model.video.model_copy(
                update={"samplers": ("euler", "euler_ancestral")}
            )
        }
    )
    nodes, placed = placement(model)
    retake = RenderRequest(
        prompt="a fox",
        seconds=2,
        size="512x512",
        sampler="euler_ancestral",
        editing=Editing(operation="retake", start_seconds=0.0, end_seconds=1.0),
        references=(Reference(role="source", asset_sha256="c" * 64),),
    )
    with pytest.raises(PlanError, match="uses its own euler sampler"):
        plan_render(retake, [model], nodes, placed, default_model=None)
    # The workflow's own sampler, or none, plans.
    plan_render(
        retake.model_copy(update={"sampler": "euler"}),
        [model],
        nodes,
        placed,
        default_model=None,
    )
