# pyright: reportPrivateUsage=false
"""The engine settings a shot may change: the engine's own lists and defaults."""

import copy
from typing import Any

import pytest
from pydantic import ValidationError
from skulk_capability_nodes.describe import (
    CONTROL_RESPONSE_MAX_BYTES,
    worst_case_describe_bytes,
)
from skulk_capability_sdk.contracts import (
    MAX_MANIFEST_BYTES,
    MAX_STARTUP_BYTES,
    Startup,
    canonical,
)

from foxlight_video_studio.contracts import (
    PLAN_ID,
    Reference,
    RenderPlan,
    RenderRequest,
    StudioSettings,
    build_manifest,
)
from foxlight_video_studio.planning import PlanError, card_engine, plan_render
from foxlight_video_studio.skulk_api import VideoModel
from tests.test_video_studio import CATALOG, H3, REF, _fleet

SAMPLERS = ["res_multistep", "euler", "heun", "dpmpp_2m"]
SCHEDULERS = ["simple", "normal", "beta", "karras"]


def _published() -> list[VideoModel]:
    """The test catalog as a host that publishes its engine settings reports it."""
    catalog: list[dict[str, Any]] = copy.deepcopy(CATALOG)
    for entry in catalog:
        video = entry["video"]
        if video is None:
            continue
        video.update(
            {
                "samplers": SAMPLERS,
                "default_sampler": "res_multistep",
                "schedulers": SCHEDULERS,
                "default_scheduler": "simple",
                "video_shift": 12.0,
                "audio_shift": 3.0,
                "shift_bounds": [0.01, 100.0],
            }
        )
        if entry["id"] == H3:
            # The 768p turbo adapter was trained at a lower video shift.
            video["adapters"][1]["video_shift"] = 6.0
        if entry["id"] == REF:
            video["reference_fidelities"] = ["match", "max"]
            video["default_reference_fidelity"] = "match"
    return [VideoModel.model_validate(entry) for entry in catalog if entry["video"]]


def _plan(request: RenderRequest, models: list[VideoModel] | None = None) -> RenderPlan:
    nodes, placed = _fleet()
    return plan_render(
        request, models or _published(), nodes, placed, default_model=None
    )


def test_a_plan_starts_from_the_engine_defaults() -> None:
    """Unchanged, the plan is the engine's defaults, with each shift's source."""
    plan = _plan(RenderRequest(prompt="a fox"))
    assert (plan.sampler, plan.scheduler) == ("res_multistep", "simple")
    # The fastest adapter is the 768p one, which brings its own video shift.
    assert plan.adapter == "turbo_fl2v_4step_768p"
    assert (plan.video_shift, plan.video_shift_from) == (6.0, "adapter")
    assert (plan.audio_shift, plan.audio_shift_from) == (3.0, "card")
    assert plan.reference_fidelity is None
    full = _plan(RenderRequest(prompt="a fox", steps=20))
    assert (full.video_shift, full.video_shift_from) == (12.0, "card")


def test_the_operator_may_choose_any_setting_the_engine_offers() -> None:
    """Every listed sampler and schedule is accepted; shifts are free numbers."""
    base = _plan(RenderRequest(prompt="a fox"))
    changed = _plan(
        RenderRequest(
            prompt="a fox",
            sampler="heun",
            scheduler="karras",
            video_shift=9.5,
            audio_shift=2.0,
        )
    )
    assert (changed.sampler, changed.scheduler) == ("heun", "karras")
    assert (changed.video_shift, changed.video_shift_from) == (9.5, "request")
    assert (changed.audio_shift, changed.audio_shift_from) == (2.0, "request")
    assert changed.plan_digest != base.plan_digest
    # Where a value came from is descriptive: asking for the value the adapter
    # would have given anyway reviews the same render.
    same = _plan(RenderRequest(prompt="a fox", video_shift=6.0))
    assert same.video_shift_from == "request"
    assert same.plan_digest == base.plan_digest


def test_a_setting_the_engine_does_not_offer_is_refused() -> None:
    """Anything outside the engine's lists or range is refused with the reason."""
    with pytest.raises(PlanError, match="sampler dpm_fast"):
        _plan(RenderRequest(prompt="a fox", sampler="dpm_fast"))
    with pytest.raises(PlanError, match="schedule turbo"):
        _plan(RenderRequest(prompt="a fox", scheduler="turbo"))
    with pytest.raises(PlanError, match="reference sizing"):
        _plan(RenderRequest(prompt="a fox", reference_fidelity="max"))
    with pytest.raises(ValidationError):
        RenderRequest(prompt="a fox", video_shift=150.0)


def test_a_reference_render_sizes_its_references_as_asked() -> None:
    """Reference sizing starts at the card's default and takes either of its choices."""
    models = _published()
    reference = Reference(role="reference", asset_sha256="a" * 64)
    plan = _plan(RenderRequest(prompt="a fox", references=(reference,)), models)
    assert plan.model == REF and plan.reference_fidelity == "match"
    sharper = _plan(
        RenderRequest(
            prompt="a fox", references=(reference,), reference_fidelity="max"
        ),
        models,
    )
    assert sharper.reference_fidelity == "max"
    assert sharper.plan_digest != plan.plan_digest


def test_a_host_that_publishes_no_lists_accepts_only_the_defaults() -> None:
    """An older host renders its defaults; the studio offers nothing it cannot check."""
    older = [VideoModel.model_validate(entry) for entry in CATALOG if entry["video"]]
    plan = _plan(RenderRequest(prompt="a fox"), older)
    assert (plan.sampler, plan.scheduler) == ("res_multistep", "simple")
    assert (plan.video_shift, plan.video_shift_from) == (None, "model")
    with pytest.raises(PlanError, match="sampler euler"):
        _plan(RenderRequest(prompt="a fox", sampler="euler"), older)


def test_the_engine_tier_carries_the_engines_lists() -> None:
    """The page draws every choice from the card, never from a list of its own."""
    model = next(m for m in _published() if m.id == H3)
    engine = card_engine(model, None)
    assert (
        engine.samplers == tuple(SAMPLERS) and engine.default_sampler == "res_multistep"
    )
    assert (
        engine.schedulers == tuple(SCHEDULERS) and engine.default_scheduler == "simple"
    )
    assert (engine.video_shift, engine.audio_shift) == (12.0, 3.0)
    assert engine.shift_bounds == (0.01, 100.0)
    assert [(a.name, a.video_shift) for a in engine.adapters] == [
        ("turbo_fl2v_8step", None),
        ("turbo_fl2v_4step_768p", 6.0),
    ]
    assert engine.reference_fidelities == ()
    reference = card_engine(next(m for m in _published() if m.id == REF), None)
    assert reference.reference_fidelities == ("match", "max")
    assert reference.default_reference_fidelity == "match"


MANIFEST_HEADROOM = 16384
"""Room kept under each bound for new contracts and longer install paths."""


def test_the_manifest_fits_its_bounds_with_room() -> None:
    """The manifest, the startup record and the owner's describe reply fit, with room.

    The publisher refuses a release past any of them at build, and the owner
    refuses a startup record past its bound before the child starts; this
    says so in CI first, with the sizes, while there is still room to spend.
    """
    root = "/Library/Application Support/SkulkPluginServices/501/installations/"
    executable = (
        root + "managed." + "0" * 32 + "/generations/" + "f" * 64 + "/bundle.pyz"
    )
    manifest = build_manifest(executable=executable, executable_sha256="0" * 64)
    startup = Startup(
        socket=root + "managed." + "0" * 32 + "/control.sock",
        token="0" * 64,
        node_id="0" * 36,
        host_id="host",
        transport_id="12D3KooW" + "x" * 44,
        manifest=manifest,
        configuration=StudioSettings().model_dump(mode="json"),
    )
    sizes = {
        "manifest": (len(canonical(manifest)), MAX_MANIFEST_BYTES),
        "startup record": (len(canonical(startup)), MAX_STARTUP_BYTES),
        "describe reply": (
            worst_case_describe_bytes(manifest),
            CONTROL_RESPONSE_MAX_BYTES,
        ),
    }
    for name, (size, bound) in sizes.items():
        assert size <= bound - MANIFEST_HEADROOM, (
            f"the {name} is {size} bytes, within {MANIFEST_HEADROOM} of its "
            f"{bound}-byte bound"
        )


def test_descriptors_carry_the_whole_schema() -> None:
    """What a caller reads from the host is what ``schemas/`` records."""
    manifest = build_manifest(executable="/bundle.pyz", executable_sha256="0" * 64)
    plan = next(d for d in manifest.descriptors if d.id == PLAN_ID)
    assert plan.input_schema == RenderRequest.model_json_schema()
    assert plan.output_schema == RenderPlan.model_json_schema()
