"""A chosen mode that contradicts the attachments is refused at plan time, plainly."""

import pytest

from foxlight_video_studio.contracts import Reference, RenderRequest
from foxlight_video_studio.planning import PlanError, plan_render
from tests.test_ltx import ltx_model, placement


@pytest.mark.parametrize(
    ("mode", "references", "words"),
    [
        ("fl2va", (), "Frames mode needs a start frame"),
        (
            "t2va",
            (Reference(role="first_frame", asset_sha256="a" * 64),),
            "Text mode takes no frames",
        ),
    ],
)
async def test_a_contradicted_mode_says_what_to_change(
    mode: str, references: tuple[Reference, ...], words: str
) -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    request = RenderRequest.model_validate(
        {"prompt": "a fox", "seconds": 2, "mode": mode, "references": references}
    )
    with pytest.raises(PlanError, match=words):
        plan_render(request, [model], nodes, placed, default_model=None)


async def test_a_mode_that_agrees_with_the_attachments_plans() -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    request = RenderRequest(
        prompt="a fox",
        seconds=2,
        mode="fl2va",
        references=(Reference(role="first_frame", asset_sha256="a" * 64),),
    )
    assert (
        plan_render(request, [model], nodes, placed, default_model=None).mode == "fl2va"
    )
