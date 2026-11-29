# pyright: reportPrivateUsage=false
"""A shot that follows an ordinary clip: the guide the render derives from it."""

import asyncio
import copy
import hashlib
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import JsonValue, ValidationError

from foxlight_video_studio.contracts import (
    ASSETS_ID,
    RENDER_ID,
    Reference,
    RenderRequest,
)
from foxlight_video_studio.planning import (
    PlanError,
    card_engine,
    derive_mode,
    plan_render,
)
from foxlight_video_studio.skulk_api import VideoModel
from tests.test_video_studio import (
    CATALOG,
    H3,
    REF,
    FakeSkulk,
    _fleet,
    _invoke,
    _studio,
)

CLIP = b"\x00\x00\x00\x18ftypisom" + b"\x00" * 32
CLIP_SHA = hashlib.sha256(CLIP).hexdigest()


def _guided_catalog() -> list[dict[str, Any]]:
    """The test catalog as a host that derives guides reports it."""
    catalog: list[dict[str, Any]] = copy.deepcopy(CATALOG)
    for entry in catalog:
        video = entry["video"]
        if video is None:
            continue
        if entry["id"] == H3:
            video["guides"] = [
                {"kind": "pose", "modes": ["t2va", "fl2va"]},
                {"kind": "edges", "modes": ["t2va", "fl2va"]},
            ]
            video["default_guide"] = "pose"
    return catalog


def _models() -> list[VideoModel]:
    return [VideoModel.model_validate(e) for e in _guided_catalog() if e["video"]]


def _plan(request: RenderRequest):  # noqa: ANN202
    nodes, placed = _fleet()
    return plan_render(request, _models(), nodes, placed, default_model=None)


def _control(sha: str = CLIP_SHA) -> Reference:
    return Reference(role="control", asset_sha256=sha)


def test_a_control_clip_never_decides_the_mode() -> None:
    assert derive_mode(RenderRequest(prompt="x", references=(_control(),))) == "t2va"
    first = Reference(role="first_frame", asset_sha256="a" * 64)
    assert (
        derive_mode(RenderRequest(prompt="x", references=(first, _control())))
        == "fl2va"
    )


def test_a_guided_plan_resolves_the_card_default_and_binds_the_digest() -> None:
    plain = _plan(RenderRequest(prompt="a fox", seed=1))
    guided = _plan(RenderRequest(prompt="a fox", seed=1, references=(_control(),)))
    assert plain.control_kind is None and plain.control_start is None
    assert (guided.control_kind, guided.control_start, guided.control_end) == (
        "pose",
        0.0,
        1.0,
    )
    # The strength stays the card's unless the shot sets one.
    assert guided.control_strength is None
    edges = _plan(
        RenderRequest(
            prompt="a fox",
            seed=1,
            references=(_control(),),
            control_kind="edges",
            control_strength=0.6,
            control_end=0.5,
        )
    )
    assert (edges.control_kind, edges.control_strength, edges.control_end) == (
        "edges",
        0.6,
        0.5,
    )
    assert len({plain.plan_digest, guided.plan_digest, edges.plan_digest}) == 3


def test_a_guide_the_card_cannot_derive_is_refused_with_what_it_can() -> None:
    with pytest.raises(
        PlanError,
        match=(
            "cannot make a depth guide for Text mode shots; "
            "it makes pose and edges guides"
        ),
    ):
        _plan(
            RenderRequest(
                prompt="a fox", references=(_control(),), control_kind="depth"
            )
        )
    # A card whose host lists no guides derives none.
    with pytest.raises(
        PlanError, match="cannot make a pose guide for References mode shots$"
    ):
        _plan(
            RenderRequest(
                prompt="a fox",
                model=REF,
                references=(
                    _control(),
                    Reference(role="reference", asset_sha256="b" * 64),
                ),
            )
        )


def test_a_card_without_its_default_guide_takes_the_first_it_derives() -> None:
    """A host without the pose weights publishes edges alone and no default."""
    catalog = _guided_catalog()
    entry = next(e for e in catalog if e["id"] == H3)
    entry["video"]["guides"] = [{"kind": "edges", "modes": ["t2va", "fl2va"]}]
    entry["video"]["default_guide"] = None
    models = [VideoModel.model_validate(e) for e in catalog if e["video"]]
    nodes, placed = _fleet()
    plan = plan_render(
        RenderRequest(prompt="a fox", references=(_control(),)),
        models,
        nodes,
        placed,
        default_model=None,
    )
    assert plan.control_kind == "edges"
    with pytest.raises(PlanError, match="it makes edges guides"):
        plan_render(
            RenderRequest(
                prompt="a fox", references=(_control(),), control_kind="pose"
            ),
            models,
            nodes,
            placed,
            default_model=None,
        )


def test_guide_settings_follow_their_rules() -> None:
    with pytest.raises(ValidationError, match="control_kind needs a control clip"):
        RenderRequest(prompt="x", control_kind="pose")
    with pytest.raises(ValidationError, match="at most one control clip"):
        RenderRequest(prompt="x", references=(_control(), _control("c" * 64)))
    with pytest.raises(ValidationError, match="control_start must come before"):
        RenderRequest(
            prompt="x", references=(_control(),), control_start=0.8, control_end=0.2
        )


def test_the_engine_tier_carries_the_cards_guides() -> None:
    model = next(m for m in _models() if m.id == H3)
    engine = card_engine(model, None)
    assert [(g.kind, g.modes) for g in engine.guides] == [
        ("pose", ("t2va", "fl2va")),
        ("edges", ("t2va", "fl2va")),
    ]
    assert engine.default_guide == "pose"
    reference = card_engine(next(m for m in _models() if m.id == REF), None)
    assert reference.guides == () and reference.default_guide is None


def test_the_engine_tier_carries_the_controlnets_defaults() -> None:
    catalog = _guided_catalog()
    entry = next(e for e in catalog if e["id"] == H3)
    entry["video"]["control_strength_bounds"] = [0.0, 10.0]
    entry["video"]["default_control_strength"] = 0.9
    entry["video"]["default_control_window"] = [0.0, 1.0]
    engine = card_engine(VideoModel.model_validate(entry), None)
    assert engine.control_strength_bounds == (0.0, 10.0)
    assert engine.default_control_strength == 0.9
    assert engine.default_control_window == (0.0, 1.0)
    # A host from before the defaults were published names no strength; the
    # bounds and window are the ControlNet apply node's own.
    older = card_engine(next(m for m in _models() if m.id == H3), None)
    assert older.default_control_strength is None
    assert older.control_strength_bounds == (0.0, 10.0)
    assert older.default_control_window == (0.0, 1.0)


class GuidedSkulk(FakeSkulk):
    """A host whose catalog lists the guides each card derives."""

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/models":
            return httpx.Response(
                200, json={"object": "list", "data": _guided_catalog()}
            )
        return super().handler(request)


async def _finish(studio: Any, operation_id: str) -> dict[str, JsonValue]:  # noqa: ANN401
    reply = None
    for _ in range(500):
        reply = await studio.invoke(
            _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
        )
        assert reply.payload is not None
        if reply.payload["state"] in ("succeeded", "failed"):
            break
        await asyncio.sleep(0.01)
    assert reply is not None and reply.payload is not None
    return reply.payload


async def test_a_guided_render_sends_the_clip_and_the_resolved_guide(
    tmp_path: Path,
) -> None:
    fake = GuidedSkulk()
    (tmp_path / "data").mkdir(mode=0o700)
    library = tmp_path / "data" / "assets"
    library.mkdir(mode=0o700)
    (library / f"{CLIP_SHA}.mp4").write_bytes(CLIP)
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        payload: dict[str, JsonValue] = {
            "prompt": "a fox dances",
            "seed": 3,
            "references": [{"role": "control", "asset_sha256": CLIP_SHA}],
            "control_strength": 0.8,
        }
        plan = await studio.plan(payload)
        assert plan.mode == "t2va" and plan.control_kind == "pose"
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {"op": "start", "input": {**payload, "plan_digest": plan.plan_digest}},
            )
        )
        assert started.payload is not None
        final = await _finish(studio, str(started.payload["operation_id"]))
        assert final["state"] == "succeeded", final
        raw = fake.multipart_bodies[-1]
        assert raw.count(b'name="control"; filename=') == 1

        def field(name: bytes) -> bytes:
            return (
                raw.split(b'name="' + name + b'"', 1)[1]
                .split(b"\r\n\r\n", 1)[1]
                .split(b"\r\n", 1)[0]
            )

        assert field(b"control_kind") == b"pose"
        assert field(b"control_strength") == b"0.8"
        assert (field(b"control_start"), field(b"control_end")) == (b"0.0", b"1.0")
    finally:
        await studio.stop()


async def test_a_finished_take_joins_the_library_to_guide_another(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox", "seed": 3}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        assert (await _finish(studio, operation_id))["state"] == "succeeded"
        taken = await studio.invoke(
            _invoke(ASSETS_ID, {"op": "take", "operation_id": operation_id})
        )
        assert taken.error is None and taken.payload is not None
        imported = taken.payload["imported"]
        assert imported == hashlib.sha256(fake.clip).hexdigest()
        kinds = {a["sha256"]: a["kind"] for a in taken.payload["assets"]}  # type: ignore[index, union-attr]
        assert kinds[imported] == "video"
        missing = await studio.invoke(
            _invoke(ASSETS_ID, {"op": "take", "operation_id": "never-ran"})
        )
        assert missing.error == "provider_error"
    finally:
        await studio.stop()


def test_refinement_names_the_content_not_the_guide() -> None:
    """The guide steers structure; the rewritten prompt labels only content."""
    from foxlight_video_studio.contracts import RefineRequest
    from foxlight_video_studio.refine import assign_labels

    first = Reference(role="first_frame", asset_sha256="a" * 64)
    request = RefineRequest(prompt="a fox", references=(first, _control()))
    labels = assign_labels(request, {"a" * 64: "image", CLIP_SHA: "video"})
    assert [(label.role, label.label) for label in labels] == [
        ("first_frame", "Picture 1")
    ]
