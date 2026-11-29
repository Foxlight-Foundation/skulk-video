"""A reviewed plan's digest stays the same across releases that add fields."""

from foxlight_video_studio.contracts import RenderRequest
from foxlight_video_studio.planning import plan_render
from tests.test_ltx import ltx_model, placement

PINNED: str = "471089ddb16cfca36745bf90f41d2311da96ad0ec3a9f65f40b117697871ce4c"
"""The digest of one fixed plan. A change here invalidates every take's
recorded digest; if a change is meant, it needs a reason in its PR."""


async def test_the_digest_of_a_fixed_plan_is_pinned() -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    plan = plan_render(
        RenderRequest(prompt="a fox in snow", seconds=2, seed=7),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert plan.plan_digest == PINNED


async def test_an_unset_field_does_not_move_the_digest() -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    plain = plan_render(
        RenderRequest(prompt="a fox in snow", seconds=2, seed=7),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    # Spelling out a field as unset is the same plan as leaving it out, which
    # is what every take recorded before the field existed did.
    spelled = plan_render(
        RenderRequest(
            prompt="a fox in snow",
            seconds=2,
            seed=7,
            inpainting=None,
            union_control=None,
            motion_tracks=None,
        ),
        [model],
        nodes,
        placed,
        default_model=None,
    )
    assert spelled.plan_digest == plain.plan_digest
