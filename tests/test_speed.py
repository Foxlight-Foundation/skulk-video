# pyright: reportPrivateUsage=false
"""Render estimates learned from each host's own renders, and nothing else."""

import asyncio
import json
import math
from pathlib import Path
from typing import Any

import httpx
import pytest
from skulk_capability_sdk.operations import OperationStatus

from foxlight_video_studio.contracts import (
    MAX_TIMINGS,
    CardEngine,
    HostSpeed,
    RenderRequest,
    Timing,
)
from foxlight_video_studio.planning import card_engine, plan_render, quality_options
from foxlight_video_studio.speed import (
    GROW_EXPONENT,
    SAMPLER_PASSES,
    SHRINK_EXPONENT,
    TimingLog,
    canvas_volume,
    estimate_basis,
    estimate_seconds,
    learn,
    model_passes,
    seconds_per_pass,
)
from tests.test_engine_settings import _published
from tests.test_video_studio import (
    H3,
    RENDER_ID,
    FakeSkulk,
    _fleet,
    _invoke,
    _models,
    _studio,
)


def _estimate(
    speed: HostSpeed | None,
    sampler: str,
    steps: int,
    width: int,
    height: int,
    frames: int,
) -> int | None:
    return estimate_seconds(
        speed, model_passes(sampler, steps), canvas_volume(width, height, frames)
    )


HOST = "render-host"
"""The fixture fleet's render host: it publishes no installation id, so the
studio knows it by its name."""


def _timing(
    *,
    job: str = "job-1",
    width: int = 768,
    height: int = 768,
    frames: int = 107,
    sampler: str = "res_multistep",
    steps: int = 4,
    sampling: float = 40.0,
    total: float = 50.0,
    host: str = HOST,
    model: str = H3,
) -> Timing:
    passes = model_passes(sampler, steps)
    assert passes is not None
    return Timing(
        job_id=job,
        host_key=host,
        host=host,
        model=model,
        width=width,
        height=height,
        frames=frames,
        steps=steps,
        passes=passes,
        sampling_seconds=sampling,
        total_seconds=total,
        finished_at=0,
    )


def test_every_sampler_the_engine_accepts_has_a_pass_count() -> None:
    """The table covers the pinned engine's whole list, so no choice goes unpriced."""
    from skulk.shared.types.video import VIDEO_SAMPLERS

    assert set(VIDEO_SAMPLERS) == set(SAMPLER_PASSES)


@pytest.mark.parametrize(
    ("sampler", "steps", "passes"),
    [
        ("res_multistep", 4, 4),
        ("euler", 20, 20),
        ("heun", 4, 7),
        ("dpmpp_sde", 8, 15),
        ("seeds_3", 4, 10),
        ("heunpp2", 1, 1),
        ("heunpp2", 2, 3),
        ("heunpp2", 4, 9),
        ("heun", 1, 1),
    ],
)
def test_a_sampler_costs_its_evaluations(sampler: str, steps: int, passes: int) -> None:
    """Second-order samplers evaluate twice per step and once on the last."""
    assert model_passes(sampler, steps) == passes


def test_an_unknown_sampler_is_unpriced() -> None:
    assert model_passes("tomorrows_sampler", 4) is None
    speed = learn([_timing()], HOST, H3)
    assert _estimate(speed, "tomorrows_sampler", 4, 768, 768, 107) is None


def test_nothing_is_known_before_a_host_renders() -> None:
    """No render, no estimate: no figure is carried from another machine."""
    assert learn([], HOST, H3) is None
    assert _estimate(None, "res_multistep", 4, 768, 768, 107) is None
    assert "no estimate" in estimate_basis(None)


def test_speed_belongs_to_one_host_and_one_card() -> None:
    timings = [_timing(host="elsewhere"), _timing(model="another-card")]
    assert learn(timings, HOST, H3) is None


def test_one_render_predicts_itself() -> None:
    """With one render the start folds into the passes, and the render reproduces."""
    speed = learn([_timing(sampling=40.0, total=52.0)], HOST, H3)
    assert speed is not None
    assert speed.start_seconds == 0 and speed.tail_seconds == 12.0
    assert speed.points[0].seconds_per_pass == 10.0
    assert _estimate(speed, "res_multistep", 4, 768, 768, 107) == 52
    assert estimate_basis(speed) == f"learned from 1 render on {HOST}"


def test_renders_at_one_canvas_separate_the_start_from_the_passes() -> None:
    """Different step counts at one canvas tell the staging apart from the work."""
    timings = [
        _timing(job="a", steps=4, sampling=30.0 + 4 * 10.0, total=75.0),
        _timing(job="b", steps=8, sampling=30.0 + 8 * 10.0, total=115.0),
    ]
    speed = learn(timings, HOST, H3)
    assert speed is not None
    assert math.isclose(speed.start_seconds, 30.0)
    assert math.isclose(speed.points[0].seconds_per_pass, 10.0)
    # A twenty-step render is priced from the separated terms, not from
    # either render's per-step average.
    assert _estimate(speed, "res_multistep", 20, 768, 768, 107) == 30 + 200 + 5
    # A second-order sampler costs its extra evaluations.
    assert _estimate(speed, "heun", 4, 768, 768, 107) == 30 + 70 + 5


def test_between_rendered_canvases_the_host_slope_applies() -> None:
    small = canvas_volume(480, 480, 107)
    large = canvas_volume(960, 960, 107)
    timings = [
        _timing(job="s", width=480, height=480, sampling=4 * 2.0, total=8.0),
        _timing(job="l", width=960, height=960, sampling=4 * 32.0, total=128.0),
    ]
    speed = learn(timings, HOST, H3)
    assert speed is not None
    assert [point.volume for point in speed.points] == [small, large]
    assert math.isclose(seconds_per_pass(speed, small), 2.0)
    assert math.isclose(seconds_per_pass(speed, large), 32.0)
    # Four times the volume costs sixteen times as much here: halfway in
    # log-log space is twice the volume at four times the cost.
    middle = canvas_volume(480, 960, 107)
    assert math.isclose(seconds_per_pass(speed, middle), 8.0)


def test_beyond_rendered_canvases_the_architecture_prior_applies() -> None:
    speed = learn([_timing(sampling=40.0, total=40.0)], HOST, H3)
    assert speed is not None
    base = canvas_volume(768, 768, 107)
    assert math.isclose(seconds_per_pass(speed, base * 4), 10.0 * 4**GROW_EXPONENT)
    assert math.isclose(
        seconds_per_pass(speed, base // 4), 10.0 * (1 / 4) ** SHRINK_EXPONENT
    )
    # The clip length is part of the volume: a longer clip costs more.
    longer = _estimate(speed, "res_multistep", 4, 768, 768, 362)
    shorter = _estimate(speed, "res_multistep", 4, 768, 768, 107)
    assert longer is not None and shorter is not None and longer > shorter


def test_the_log_keeps_each_render_once_and_stays_bounded(tmp_path: Path) -> None:
    log = TimingLog(tmp_path / "timings.json")
    log.record(_timing(job="a"))
    log.record(_timing(job="a", sampling=999.0))
    assert [t.sampling_seconds for t in log.timings()] == [40.0]
    for index in range(MAX_TIMINGS + 5):
        log.record(_timing(job=f"j{index}"))
    reread = TimingLog(tmp_path / "timings.json")
    assert len(reread.timings()) == MAX_TIMINGS
    assert reread.timings()[-1].job_id == f"j{MAX_TIMINGS + 4}"


def test_a_damaged_log_costs_only_what_it_held(tmp_path: Path) -> None:
    path = tmp_path / "timings.json"
    path.write_text("not json")
    assert TimingLog(path).timings() == ()
    good = _timing(job="kept").model_dump(mode="json")
    path.write_text(json.dumps([{"job_id": "broken"}, good, 7]))
    assert [t.job_id for t in TimingLog(path).timings()] == ["kept"]


def test_the_plan_prices_from_learning_and_its_digest_ignores_it() -> None:
    """A render finishing between review and start must not move the digest."""
    nodes, placed = _fleet()
    request = RenderRequest(prompt="a fox", seed=1)
    before = plan_render(request, _published(), nodes, placed, default_model=None)
    assert before.estimated_seconds is None
    assert before.estimate_basis is not None and "no estimate" in before.estimate_basis
    learned = plan_render(
        request,
        _published(),
        nodes,
        placed,
        default_model=None,
        timings=[
            _timing(width=before.width, height=before.height, frames=before.frames)
        ],
    )
    assert learned.estimated_seconds is not None
    assert learned.estimate_basis == f"learned from 1 render on {HOST}"
    assert learned.plan_digest == before.plan_digest


def _page_estimate(
    engine: CardEngine, sampler: str, steps: int, plan_size: tuple[int, int]
) -> int | None:
    """The page's own arithmetic, from nothing but the card's published facts."""
    if engine.speed is None or sampler not in engine.samplers:
        return None
    cost = engine.sampler_passes[engine.samplers.index(sampler)]
    if cost is None:
        return None
    per_step, saved = cost
    passes = max(steps, per_step * steps - saved)
    frames = engine.default_seconds * engine.fps
    multiple, offset = engine.frame_grid_multiple, engine.frame_grid_offset
    if multiple > 1:
        frames = max(1, math.ceil((frames - offset) / multiple)) * multiple + offset
    volume = plan_size[0] * plan_size[1] * frames
    return int(
        engine.speed.start_seconds
        + passes * seconds_per_pass(engine.speed, volume)
        + engine.speed.tail_seconds
    )


def test_the_page_and_the_presets_price_alike() -> None:
    """The page prices from the card's facts; they must give the preset's figure."""
    model = next(m for m in _published() if m.id == H3)
    nodes, placed = _fleet()
    plan = plan_render(
        RenderRequest(prompt="x"), [model], nodes, placed, default_model=None
    )
    speed = learn(
        [_timing(width=plan.width, height=plan.height, frames=plan.frames)], HOST, H3
    )
    engine = card_engine(model, speed)
    assert engine.speed == speed and engine.default_seconds == plan.seconds
    options = quality_options(model, speed)
    assert all(option.estimated_seconds is not None for option in options)
    for option in options:
        assert option.estimated_seconds == _page_estimate(
            engine, "res_multistep", option.steps, (plan.width, plan.height)
        )
    # A second-order sampler is priced by its own count on both sides.
    assert _page_estimate(engine, "heun", 4, (plan.width, plan.height)) == _estimate(
        speed, "heun", 4, plan.width, plan.height, plan.frames
    )


def test_a_host_that_lists_no_samplers_is_priced_nowhere() -> None:
    """The page cannot price an unlisted sampler, so neither does the plan."""
    model = _models()[0]
    nodes, placed = _fleet()
    speed = learn([_timing()], HOST, H3)
    assert card_engine(model, speed).samplers == ()
    assert all(o.estimated_seconds is None for o in quality_options(model, speed))
    plan = plan_render(
        RenderRequest(prompt="x"),
        [model],
        nodes,
        placed,
        default_model=None,
        timings=[_timing()],
    )
    assert plan.estimated_seconds is None


class LearningSkulk(FakeSkulk):
    """A host whose finished jobs say which card and sampler they ran."""

    def handler(self, request: httpx.Request) -> httpx.Response:
        response = super().handler(request)
        path = request.url.path
        if not path.startswith("/v1/videos/") or path.endswith(("/content", "/cancel")):
            return response
        body: dict[str, Any] = json.loads(response.content)
        if body.get("status") == "completed":
            body["model"] = H3
            body["stats"]["engine"] = {"sampler": "res_multistep", "steps": 8}
        return httpx.Response(response.status_code, json=body)


async def test_a_finished_render_teaches_its_host(tmp_path: Path) -> None:
    """The collected take's timing is remembered and prices the next plan."""
    fake = LearningSkulk()
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox", "seed": 3}})
        )
        assert started.payload is not None
        operation = OperationStatus.model_validate(started.payload).operation_id
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation})
            )
            assert reply.payload is not None
            if OperationStatus.model_validate(reply.payload).state == "succeeded":
                break
            await asyncio.sleep(0.01)
        [timing] = studio.timings.timings()
        assert (timing.host, timing.model, timing.steps, timing.passes) == (
            HOST,
            H3,
            8,
            8,
        )
        assert (timing.sampling_seconds, timing.total_seconds) == (4.0, 4.0)
        report = await studio.readiness()
        engine = next(engine for engine in report.engines if engine.model == H3)
        assert engine.speed is not None and engine.speed.renders == 1
    finally:
        await studio.stop()
