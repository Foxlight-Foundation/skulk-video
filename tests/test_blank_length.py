"""A shot that leaves the length blank renders a usable clip on every card."""

from foxlight_video_studio.contracts import RenderRequest
from foxlight_video_studio.planning import (
    LTX_BLANK_SECONDS,
    blank_seconds,
    card_engine,
    plan_render,
)
from tests.test_ltx import ltx_model, placement


async def test_a_blank_ltx_length_renders_five_seconds_not_the_minimum() -> None:
    model = await ltx_model()
    # The card's minimum is one second, which reads as a broken first take.
    assert model.video.min_seconds < LTX_BLANK_SECONDS <= model.video.max_seconds
    nodes, placed = placement(model)
    plan = plan_render(
        RenderRequest(prompt="a fox in snow"),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert plan.seconds == LTX_BLANK_SECONDS
    # The page shows the same length the plan renders.
    assert card_engine(model, None).default_seconds == LTX_BLANK_SECONDS


async def test_the_blank_length_stays_inside_the_card_range() -> None:
    model = await ltx_model()
    short = model.model_copy(
        update={"video": model.video.model_copy(update={"max_seconds": 3})}
    )
    long = model.model_copy(
        update={"video": model.video.model_copy(update={"min_seconds": 8})}
    )
    assert blank_seconds(short) == 3
    assert blank_seconds(long) == 8


async def test_an_explicit_length_is_kept() -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    plan = plan_render(
        RenderRequest(prompt="a fox in snow", seconds=2),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert plan.seconds == 2


async def test_automatic_duration_with_a_blank_length_reaches_the_cards_longest() -> (
    None
):
    model = await ltx_model()
    if not model.video.automatic_duration:
        model = model.model_copy(
            update={
                "video": model.video.model_copy(
                    update={
                        "automatic_duration": True,
                        "automatic_duration_modes": ("t2va",),
                    }
                )
            }
        )
    nodes, placed = placement(model)
    # From two seconds up to the card's longest clip, as Core bounds it:
    # valid, not refused against the card's one-second minimum.
    plan = plan_render(
        RenderRequest(
            prompt="a fox in snow", mode="t2va", duration="auto", duration_min_seconds=2
        ),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert plan.seconds == model.video.max_seconds
