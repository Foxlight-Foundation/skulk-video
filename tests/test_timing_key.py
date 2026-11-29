"""A render's measured timing finds its plan, whatever spelling and order Core uses."""

import json

from pydantic import JsonValue
from skulk.shared.types.video import VideoGenerationTaskParams

from foxlight_video_studio.contracts import Reference, RenderRequest, Timing
from foxlight_video_studio.planning import plan_render, resolved_parameters
from foxlight_video_studio.speed import estimate_exact, exact_timing_key
from tests.test_ltx import ltx_model, placement


async def test_core_serialization_of_anchors_matches_the_planned_key() -> None:
    """Core's camelCase and its own reference order describe the same work."""
    model = await ltx_model()
    nodes, placed = placement(model)
    request = RenderRequest(
        prompt="a fox",
        seconds=2,
        references=(
            Reference(role="keyframe", asset_sha256="b" * 64, at_seconds=1.0),
            Reference(role="first_frame", asset_sha256="a" * 64),
        ),
    )
    plan = plan_render(request, [model], nodes, placed, default_model=None)
    planned = resolved_parameters(plan, request)
    # Core's task, as /state shows it: the references it materialized from the
    # uploads, numbered in its own role order, through its serializer's aliases.
    materialized = [
        {
            "slot": 0,
            "kind": "image",
            "role": "first_frame",
            "media_type": "image/png",
            "size_bytes": 1,
            "sha256": "a" * 64,
        },
        {
            "slot": 1,
            "kind": "image",
            "role": "keyframe",
            "media_type": "image/png",
            "size_bytes": 1,
            "sha256": "b" * 64,
            "at_seconds": 1.0,
        },
    ]
    core = VideoGenerationTaskParams.model_validate_json(
        json.dumps(
            {
                **planned,
                "references": materialized,
                "reference_bytes": 2,
                "total_input_chunks": 2,
            }
        )
    )
    observed = json.loads(core.model_dump_json(by_alias=True))
    assert "atSeconds" in json.dumps(observed)
    identity = "a" * 64
    assert exact_timing_key(identity, observed) == exact_timing_key(identity, planned)


async def test_a_moved_keyframe_is_different_work() -> None:
    model = await ltx_model()
    nodes, placed = placement(model)

    def planned(at: float) -> dict[str, JsonValue]:
        request = RenderRequest(
            prompt="a fox",
            seconds=2,
            references=(
                Reference(role="first_frame", asset_sha256="a" * 64),
                Reference(role="keyframe", asset_sha256="b" * 64, at_seconds=at),
            ),
        )
        plan = plan_render(request, [model], nodes, placed, default_model=None)
        return resolved_parameters(plan, request)

    identity = "a" * 64
    assert exact_timing_key(identity, planned(0.5)) != exact_timing_key(
        identity, planned(1.0)
    )


BASELINE: dict[str, JsonValue] = {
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


def test_a_render_without_union_keeps_its_recorded_key() -> None:
    """Timings recorded by the previous release still find their plan."""
    assert exact_timing_key("a" * 64, BASELINE) == (
        "654a715ae3fd90070ade46726a92904431fd124ca1fd6dd21f9b24f536093a6a"
    )


def test_the_union_guide_and_its_preprocessing_are_different_work() -> None:
    def union(guide: str, preprocessed: bool, strength: float) -> dict[str, JsonValue]:
        return {
            **BASELINE,
            "union_control": {
                "guide": guide,
                "preprocessed": preprocessed,
                "adapter_strength": strength,
            },
        }

    identity = "a" * 64
    edges = exact_timing_key(identity, union("edges", False, 1.0))
    assert edges != exact_timing_key(identity, BASELINE)
    assert edges != exact_timing_key(identity, union("depth", False, 1.0))
    assert edges != exact_timing_key(identity, union("edges", True, 1.0))
    # A weight does not change the work, and Core's camelCase is the same key.
    assert edges == exact_timing_key(identity, union("edges", False, 0.5))
    assert edges == exact_timing_key(
        identity,
        {
            **BASELINE,
            "unionControl": {"guide": "edges", "preprocessed": False},
        },
    )


def test_a_cached_rerun_does_not_set_the_estimate() -> None:
    def timing(job: str, sampling: float, total: float) -> Timing:
        return Timing(
            job_id=job,
            host_key="install",
            host="New GPU",
            model="ltx",
            width=512,
            height=512,
            frames=49,
            steps=11,
            passes=11,
            sampling_seconds=sampling,
            total_seconds=total,
            finished_at=1,
            execution_key="e" * 64,
        )

    fresh = timing("fresh", 80.0, 98.0)
    # An earlier release recorded a same-seed rerun's cached result.
    assert estimate_exact([fresh, timing("cached", 0.0, 1.5)], "e" * 64) == 98
    assert estimate_exact([timing("cached", 0.0, 1.5)], "e" * 64) is None
