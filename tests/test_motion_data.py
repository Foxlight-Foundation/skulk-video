"""Trajectory JSON is validated media rather than an executable metadata escape."""

import io
import json
from pathlib import Path

import pytest
from skulk.shared.types.motion_geometry import validate_motion_geometry as core_geometry
from skulk.shared.types.video_motion import VideoMotionTrackData

from foxlight_video_studio.assets import AssetLibrary, AssetRefused
from foxlight_video_studio.motion_data import MAX_MOTION_BYTES, parse_motion_data
from foxlight_video_studio.motion_geometry import validate_motion_geometry


def encoded(**changes: object) -> bytes:
    """Build a tiny complete path independent of any model or device."""
    return json.dumps(
        {
            "version": 1,
            "frame_count": 9,
            "tracks": [[{"x": 0.5, "y": 0.5}] * 9],
            **changes,
        }
    ).encode()


def test_motion_asset_round_trip_matches_the_pinned_core(tmp_path: Path) -> None:
    raw = encoded()
    library = AssetLibrary(tmp_path / "assets")
    digest = library.import_stream(io.BytesIO(raw).read, len(raw))
    record = library.report().assets[0]
    assert (record.sha256, record.kind, record.media_type) == (
        digest,
        "data",
        "application/json",
    )
    saved = (library.directory / f"{digest}.json").read_bytes()
    assert parse_motion_data(saved).model_dump(
        mode="json"
    ) == VideoMotionTrackData.model_validate_json(saved).model_dump(mode="json")


@pytest.mark.parametrize(
    "changes",
    [
        {"version": True},
        {"version": 2},
        {"frame_count": 10},
        {"tracks": []},
        {"tracks": [[{"x": 0.0, "y": 0.0}]]},
        {"tracks": [[{"x": float("nan"), "y": 0.0}] * 9]},
        {"tracks": [[{"x": 1.01, "y": 0.0}] * 9]},
        {"execute": "anything"},
    ],
)
def test_invalid_paths_never_become_library_entries(
    tmp_path: Path, changes: dict[str, object]
) -> None:
    raw = encoded(**changes)
    library = AssetLibrary(tmp_path / "assets")
    with pytest.raises(AssetRefused):
        library.import_stream(io.BytesIO(raw).read, len(raw))
    assert library.report().assets == ()
    assert not list(library.directory.glob(".import-*"))


def test_motion_bytes_have_an_independent_upload_bound(tmp_path: Path) -> None:
    raw = encoded() + b" " * MAX_MOTION_BYTES
    library = AssetLibrary(tmp_path / "assets")
    with pytest.raises(AssetRefused, match="4 MiB"):
        library.import_stream(io.BytesIO(raw).read, len(raw))
    assert library.report().assets == ()


@pytest.mark.parametrize(
    "width,height,frames",
    [
        (128, 128, 9),
        (768, 512, 97),
        (512, 768, 73),
        (768, 768, 97),
        (4096, 128, 25),
        (128, 4096, 25),
        (512, 512, 2881),
        (4160, 128, 25),
        (512, 512, 26),
    ],
)
def test_admission_geometry_matches_core(width: int, height: int, frames: int) -> None:
    try:
        expected = core_geometry(width, height, frames)
    except ValueError:
        with pytest.raises(ValueError):
            validate_motion_geometry(width, height, frames)
    else:
        assert validate_motion_geometry(width, height, frames) == expected


def test_documented_path_is_a_complete_importable_asset() -> None:
    raw = (
        Path(__file__).resolve().parents[1] / "docs/examples/motion-path-v1.json"
    ).read_bytes()
    data = parse_motion_data(raw)
    assert data.frame_count == 25
    assert data.model_dump(mode="json") == VideoMotionTrackData.model_validate_json(
        raw
    ).model_dump(mode="json")
