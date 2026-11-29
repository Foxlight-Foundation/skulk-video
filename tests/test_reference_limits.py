"""A shot with more attachments than the card conditions on is refused in the plan."""

from pathlib import Path

import pytest

from foxlight_video_studio.contracts import AssetKind, Reference, RenderRequest
from foxlight_video_studio.media import asset_kinds
from foxlight_video_studio.planning import PlanError, plan_render
from foxlight_video_studio.skulk_api import ReferenceLimits
from foxlight_video_studio.sources import MediaFacts, reference_limit_refusal
from foxlight_video_studio.workflows import Editing
from tests.test_ltx import ltx_model, placement

LTX = ReferenceLimits(max_images=8, max_videos=1, max_audio_clips=1, max_files=9)


def _digest(index: int) -> str:
    return f"{index:064x}"


def _keyframes(count: int) -> tuple[Reference, ...]:
    return (Reference(role="first_frame", asset_sha256=_digest(0)),) + tuple(
        Reference(role="keyframe", asset_sha256=_digest(index), at_seconds=index / 10)
        for index in range(1, count)
    )


def test_pictures_past_the_cards_limit_say_how_many_to_remove() -> None:
    request = RenderRequest(prompt="a fox", seconds=2, references=_keyframes(9))
    assert reference_limit_refusal(request, LTX, {}) == (
        "This card takes at most 8 pictures; this shot has 9, so remove 1"
    )
    fits = RenderRequest(prompt="a fox", seconds=2, references=_keyframes(8))
    assert reference_limit_refusal(fits, LTX, {}) is None


def test_structural_attachments_do_not_count_but_an_edits_source_does() -> None:
    guided = RenderRequest(
        prompt="a fox",
        seconds=2,
        references=(
            Reference(role="control", asset_sha256=_digest(1)),
            Reference(role="reference", asset_sha256=_digest(2)),
        ),
    )
    kinds: dict[str, AssetKind] = {_digest(1): "video", _digest(2): "video"}
    # The guide clip steers; only the reference clip is conditioning.
    assert reference_limit_refusal(guided, LTX, kinds) is None
    retake = RenderRequest(
        prompt="a fox",
        seconds=2,
        editing=Editing(operation="retake", start_seconds=0.5, end_seconds=1.5),
        references=(
            Reference(role="source", asset_sha256=_digest(1)),
            Reference(role="reference", asset_sha256=_digest(2)),
        ),
    )
    assert reference_limit_refusal(retake, LTX, kinds) == (
        "This card takes at most 1 clip; this shot has 2, so remove 1"
    )


def test_a_kind_the_card_takes_none_of_and_the_total_are_checked() -> None:
    sounds = RenderRequest(
        prompt="a fox",
        seconds=2,
        references=(Reference(role="reference", asset_sha256=_digest(1)),),
    )
    silent = ReferenceLimits(max_images=4, max_videos=1)
    assert reference_limit_refusal(sounds, silent, {_digest(1): "audio"}) == (
        "This card takes no sounds; remove the 1 sound this shot has"
    )
    # A reference the library cannot name still counts toward the total.
    assert reference_limit_refusal(sounds, silent, {}) is None
    tight = ReferenceLimits(max_images=8, max_videos=1, max_audio_clips=1, max_files=1)
    two = RenderRequest(
        prompt="a fox",
        seconds=2,
        references=(
            Reference(role="first_frame", asset_sha256=_digest(1)),
            Reference(role="reference", asset_sha256=_digest(2)),
        ),
    )
    assert reference_limit_refusal(two, tight, {}) == (
        "This card takes at most 1 attachment; this shot has 2, so remove 1"
    )


async def test_the_plan_refuses_nine_pictures_on_ltx() -> None:
    model = await ltx_model()
    assert model.video.reference_limits == LTX
    nodes, placed = placement(model)
    request = RenderRequest(prompt="a fox", seconds=2, references=_keyframes(9))
    with pytest.raises(PlanError, match="at most 8 pictures; this shot has 9"):
        plan_render(request, [model], nodes, placed, default_model=None)
    with pytest.raises(PlanError, match="at most 8 pictures"):
        plan_render(
            request, [model], nodes, placed, default_model=None, media=MediaFacts()
        )


def test_the_library_names_each_attachments_kind(tmp_path: Path) -> None:
    (tmp_path / f"{_digest(1)}.png").write_bytes(b"png")
    (tmp_path / f"{_digest(2)}.mp4").write_bytes(b"mp4")
    (tmp_path / f"{_digest(3)}.wav").write_bytes(b"wav")
    (tmp_path / f"{_digest(4)}.tmp").write_bytes(b"partial upload")
    (tmp_path / f"{_digest(5)}.mp3").symlink_to(tmp_path / f"{_digest(3)}.wav")
    assert asset_kinds(tmp_path, [_digest(index) for index in range(1, 7)]) == {
        _digest(1): "image",
        _digest(2): "video",
        _digest(3): "audio",
    }
