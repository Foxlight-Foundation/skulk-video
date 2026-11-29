# pyright: reportPrivateUsage=false
"""Regenerating a region of a take: a mask over the take's own clip."""

import hashlib
from pathlib import Path
from typing import Any

import pytest
from pydantic import JsonValue, ValidationError

from foxlight_video_studio.contracts import (
    RENDER_ID,
    Reference,
    RefineRequest,
    RenderRequest,
)
from foxlight_video_studio.planning import PlanError, derive_mode
from foxlight_video_studio.refine import assign_labels
from tests.test_guides import (
    CLIP,
    CLIP_SHA,
    GuidedSkulk,
    _control,
    _finish,
    _plan,
)
from tests.test_video_studio import REF, _invoke, _studio

MASK = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
MASK_SHA = hashlib.sha256(MASK).hexdigest()


def _region() -> tuple[Reference, Reference]:
    return (
        Reference(role="mask", asset_sha256=MASK_SHA),
        Reference(role="source", asset_sha256=CLIP_SHA),
    )


def test_a_region_never_decides_the_mode() -> None:
    assert derive_mode(RenderRequest(prompt="x", references=_region())) == "t2va"


def test_region_inputs_follow_the_engines_rules() -> None:
    mask, source = _region()
    with pytest.raises(ValidationError, match="read only behind a mask"):
        RenderRequest(prompt="x", references=(source,))
    with pytest.raises(ValidationError, match="at most one mask"):
        RenderRequest(prompt="x", references=(mask, mask))
    with pytest.raises(ValidationError, match="at most one source clip"):
        RenderRequest(prompt="x", references=(mask, source, source))
    with pytest.raises(ValidationError, match="control_kind needs a control clip"):
        RenderRequest(prompt="x", references=(mask,), control_kind="pose")
    with pytest.raises(ValidationError, match="need a control clip or a mask"):
        RenderRequest(prompt="x", control_strength=0.5)
    # A mask alone takes the ControlNet's strength and window, as a clip does.
    RenderRequest(prompt="x", references=(mask,), control_strength=0.5, control_end=0.8)


def test_a_region_plan_resolves_the_window_and_derives_no_guide() -> None:
    plain = _plan(RenderRequest(prompt="a fox", seed=1))
    region = _plan(RenderRequest(prompt="a fox", seed=1, references=_region()))
    assert (region.mode, region.control_kind) == ("t2va", None)
    assert (region.control_strength, region.control_start, region.control_end) == (
        None,
        0.0,
        1.0,
    )
    both = _plan(
        RenderRequest(
            prompt="a fox",
            seed=1,
            references=(*_region(), _control()),
            control_strength=0.7,
        )
    )
    assert (both.control_kind, both.control_strength) == ("pose", 0.7)
    assert len({plain.plan_digest, region.plan_digest, both.plan_digest}) == 3


def test_a_card_without_a_controlnet_refuses_a_region() -> None:
    reference = Reference(role="reference", asset_sha256="b" * 64)
    with pytest.raises(PlanError, match="no ControlNet for References mode"):
        _plan(
            RenderRequest(prompt="a fox", model=REF, references=(*_region(), reference))
        )


def test_refinement_names_no_region_input() -> None:
    first = Reference(role="first_frame", asset_sha256="a" * 64)
    request = RefineRequest(prompt="a fox", references=(first, *_region()))
    labels = assign_labels(
        request, {"a" * 64: "image", MASK_SHA: "image", CLIP_SHA: "video"}
    )
    assert [(label.role, label.label) for label in labels] == [
        ("first_frame", "Picture 1")
    ]


def _field(raw: bytes, name: bytes) -> bytes:
    return (
        raw.split(b'name="' + name + b'"', 1)[1]
        .split(b"\r\n\r\n", 1)[1]
        .split(b"\r\n", 1)[0]
    )


async def test_a_region_render_sends_the_mask_and_its_source(tmp_path: Path) -> None:
    fake = GuidedSkulk()
    (tmp_path / "data").mkdir(mode=0o700)
    library = tmp_path / "data" / "assets"
    library.mkdir(mode=0o700)
    (library / f"{CLIP_SHA}.mp4").write_bytes(CLIP)
    (library / f"{MASK_SHA}.png").write_bytes(MASK)
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        payload: dict[str, JsonValue] = {
            "prompt": "a fox, the sky now stormy",
            "seed": 3,
            "references": [
                {"role": "mask", "asset_sha256": MASK_SHA},
                {"role": "source", "asset_sha256": CLIP_SHA},
            ],
            "control_end": 0.6,
        }
        plan = await studio.plan(payload)
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {"op": "start", "input": {**payload, "plan_digest": plan.plan_digest}},
            )
        )
        assert started.payload is not None
        final: dict[str, Any] = await _finish(
            studio, str(started.payload["operation_id"])
        )
        assert final["state"] == "succeeded", final
        raw = fake.multipart_bodies[-1]
        assert raw.count(b'name="mask"; filename=') == 1
        assert raw.count(b'name="source_video"; filename=') == 1
        assert b'name="control"' not in raw and b'name="control_kind"' not in raw
        assert (_field(raw, b"control_start"), _field(raw, b"control_end")) == (
            b"0.0",
            b"0.6",
        )
    finally:
        await studio.stop()


async def test_a_sound_cannot_mark_a_region(tmp_path: Path) -> None:
    fake = GuidedSkulk()
    (tmp_path / "data").mkdir(mode=0o700)
    library = tmp_path / "data" / "assets"
    library.mkdir(mode=0o700)
    sound = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x00" * 24
    sound_sha = hashlib.sha256(sound).hexdigest()
    (library / f"{sound_sha}.wav").write_bytes(sound)
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "a fox",
                        "references": [{"role": "mask", "asset_sha256": sound_sha}],
                    },
                },
            )
        )
        assert started.payload is not None
        final = await _finish(studio, str(started.payload["operation_id"]))
        assert final["state"] == "failed"
        assert "a mask must be a picture or a clip" in str(final.get("error"))
    finally:
        await studio.stop()
