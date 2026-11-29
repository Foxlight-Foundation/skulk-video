"""A source clip, an opening image and motion paths are checked against the plan."""

import struct
from pathlib import Path

import pytest

from foxlight_video_studio.assets import AssetLibrary
from foxlight_video_studio.clips import ClipFacts, clip_facts
from foxlight_video_studio.contracts import Reference, RenderRequest
from foxlight_video_studio.planning import PlanError, plan_render
from foxlight_video_studio.sources import MediaFacts, source_refusal
from foxlight_video_studio.workflows import (
    Editing,
    Inpainting,
    MotionTracks,
    WorkflowSettings,
)
from tests.test_ltx import ltx_model, placement


def _box(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I4s", 8 + len(body), kind) + body


def _movie(
    width: int,
    height: int,
    fps: int,
    frames: int,
    *,
    turned: bool = False,
    declared: int | None = None,
    runs: tuple[tuple[int, int], ...] | None = None,
) -> bytes:
    """A minimal MP4: one video track with its header, timing and sample table."""
    matrix = (
        struct.pack(">9i", 0, 0x10000, 0, -0x10000, 0, 0, 0, 0, 0x40000000)
        if turned
        else struct.pack(">9i", 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
    )
    tkhd = _box(
        b"tkhd",
        bytes(4)
        + bytes(20)
        + bytes(8)
        + bytes(8)
        + matrix
        + struct.pack(">II", width << 16, height << 16),
    )
    timescale = fps * 1000
    mdhd = _box(
        b"mdhd",
        bytes(4) + bytes(8) + struct.pack(">II", timescale, frames * 1000) + bytes(4),
    )
    hdlr = _box(b"hdlr", bytes(4) + bytes(4) + b"vide" + bytes(12) + b"\x00")
    entries = runs if runs is not None else ((frames, 1000),)
    stts = _box(
        b"stts",
        bytes(4)
        + struct.pack(">I", len(entries) if declared is None else declared)
        + b"".join(struct.pack(">II", count, ticks) for count, ticks in entries),
    )
    minf = _box(b"minf", _box(b"stbl", stts))
    trak = _box(b"trak", tkhd + _box(b"mdia", mdhd + hdlr + minf))
    sound = _box(
        b"trak",
        _box(b"tkhd", bytes(84))
        + _box(b"mdia", _box(b"hdlr", bytes(8) + b"soun" + bytes(13))),
    )
    return (
        _box(b"ftyp", b"isom" + bytes(4))
        + _box(b"mdat", bytes(64))
        + _box(b"moov", sound + trak)
    )


def test_a_clips_index_gives_its_size_rate_and_frames(tmp_path: Path) -> None:
    path = tmp_path / "clip.mp4"
    path.write_bytes(_movie(512, 320, 24, 121))
    assert clip_facts(path) == ClipFacts(
        width=512, height=320, fps=24.0, frame_count=121, seconds=5.042
    )
    # A clip turned a quarter is shown on its side.
    (tmp_path / "turned.mp4").write_bytes(_movie(512, 320, 24, 25, turned=True))
    turned = clip_facts(tmp_path / "turned.mp4")
    assert turned is not None and (turned.width, turned.height) == (320, 512)
    # Anything that is not a readable movie is unknown, never an error.
    (tmp_path / "junk.mp4").write_bytes(b"not a movie")
    assert clip_facts(tmp_path / "junk.mp4") is None
    assert clip_facts(tmp_path / "missing.mp4") is None
    # Malformed boxes behind a movie's signature are unknown, never an error:
    # an empty track header, and a top-level length past any file offset.
    (tmp_path / "empty-header.mp4").write_bytes(
        _box(b"ftyp", b"isom" + bytes(4))
        + _box(b"moov", _box(b"trak", _box(b"tkhd", b"")))
    )
    assert clip_facts(tmp_path / "empty-header.mp4") is None
    (tmp_path / "huge.mp4").write_bytes(
        _box(b"ftyp", b"isom" + bytes(4))
        + struct.pack(">I4sQ", 1, b"free", 2**63 - 1)
        + bytes(8)
    )
    assert clip_facts(tmp_path / "huge.mp4") is None
    # A timing table the box does not hold in full is not summed in part.
    (tmp_path / "cut.mp4").write_bytes(_movie(512, 320, 24, 121, declared=2))
    cut = clip_facts(tmp_path / "cut.mp4")
    assert cut is not None and (cut.width, cut.frame_count, cut.fps) == (
        512,
        None,
        None,
    )


def test_the_library_lists_a_clips_facts(tmp_path: Path) -> None:
    digest = "d" * 64
    (tmp_path / f"{digest}.mp4").write_bytes(_movie(640, 384, 24, 49))
    record = next(
        asset
        for asset in AssetLibrary(tmp_path).report().assets
        if asset.sha256 == digest
    )
    assert (record.width, record.height, record.fps, record.frame_count) == (
        640,
        384,
        24.0,
        49,
    )


CLIP = "c" * 64


async def _plan(request: RenderRequest, facts: ClipFacts) -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    plan_render(
        request,
        [model],
        nodes,
        placed,
        default_model=None,
        media=MediaFacts(clips={CLIP: facts}),
    )


def _retake(seconds: int, size: str = "512x512") -> RenderRequest:
    return RenderRequest(
        prompt="a fox",
        seconds=seconds,
        size=size,
        editing=Editing(operation="retake", start_seconds=0.0, end_seconds=1.0),
        references=(Reference(role="source", asset_sha256=CLIP),),
    )


async def test_a_fitting_retake_source_plans() -> None:
    await _plan(
        _retake(2),
        ClipFacts(width=512, height=512, fps=24.0, frame_count=49, seconds=2.042),
    )


@pytest.mark.parametrize(
    ("facts", "words"),
    [
        (
            ClipFacts(512, 512, 30.0, 61, 2.0),
            "runs at 30 fps; this card renders 24 fps",
        ),
        (ClipFacts(640, 384, 24.0, 49, 2.0), "set the frame size to 640x384"),
        (ClipFacts(640, 360, 24.0, 49, 2.0), "multiple of 64 pixels"),
        (
            ClipFacts(512, 512, 24.0, 73, 3.0),
            "has 73 frames \\(3 s\\); set the length to 3 s",
        ),
        (
            ClipFacts(512, 512, 24.0, 33, 1.4),
            "plus one frame \\(25, 49, 73, 97, 121 frames\\); this clip has 33",
        ),
    ],
)
async def test_a_retake_source_that_cannot_fit_says_what_to_change(
    facts: ClipFacts, words: str
) -> None:
    with pytest.raises(PlanError, match=words):
        await _plan(_retake(2), facts)


async def test_an_extension_must_outlast_its_source() -> None:
    extend = _retake(2).model_copy(
        update={"editing": Editing(operation="extend"), "pipeline": "extend"}
    )
    with pytest.raises(PlanError, match="set the length to 3 s or more"):
        await _plan(extend, ClipFacts(512, 512, 24.0, 49, 2.0))
    with pytest.raises(PlanError, match="multiple of 8 plus one"):
        await _plan(extend, ClipFacts(512, 512, 24.0, 30, 1.2))


async def test_an_unknown_source_is_left_to_core() -> None:
    model = await ltx_model()
    nodes, placed = placement(model)
    plan_render(
        _retake(2), [model], nodes, placed, default_model=None, media=MediaFacts()
    )


def test_inpainting_needs_the_clip_inside_the_frame_and_an_opening_image_its_size() -> (
    None
):
    request = RenderRequest(
        prompt="a fox",
        seconds=2,
        size="512x512",
        inpainting=Inpainting(left=64, top=0),
        references=(
            Reference(role="source", asset_sha256=CLIP),
            Reference(role="mask", asset_sha256="a" * 64),
            Reference(role="first_frame", asset_sha256="f" * 64),
        ),
    )
    workflow = WorkflowSettings(inpainting=Inpainting(left=64, top=0))
    fits = ClipFacts(448, 512, 24.0, 49, 2.0)
    common = {"fps": 24, "width": 512, "height": 512, "frames": 49}
    assert (
        source_refusal(
            request, workflow, media=MediaFacts(clips={CLIP: fits}), **common
        )
        is None
    )
    wide = ClipFacts(512, 512, 24.0, 49, 2.0)
    said = source_refusal(
        request, workflow, media=MediaFacts(clips={CLIP: wide}), **common
    )
    assert said is not None and "does not fit the 512×512 frame at 64, 0 px" in said
    image = MediaFacts(clips={CLIP: fits}, images={"f" * 64: (1024, 1024)})
    said = source_refusal(request, workflow, media=image, **common)
    assert said is not None and "opening image is 1024×1024" in said


def test_motion_paths_must_cover_the_length() -> None:
    request = RenderRequest(
        prompt="a fox",
        seconds=2,
        motion_tracks=MotionTracks(),
        references=(Reference(role="motion_tracks", asset_sha256="e" * 64),),
    )
    workflow = WorkflowSettings(motion_tracks=MotionTracks())
    media = MediaFacts(motion_frames={"e" * 64: 73})
    said = source_refusal(
        request, workflow, fps=24, width=512, height=512, frames=49, media=media
    )
    assert (
        said == "The motion paths cover 73 frames, but this length renders 49; "
        "set the length to 3 s"
    )


def test_a_crafted_sample_count_is_bounded_by_the_box(tmp_path: Path) -> None:
    movie = _movie(512, 320, 24, 25)
    # Claim four billion timing entries in a box that holds one: nothing is
    # looped over or allocated, and the timing is unknown rather than a guess.
    crafted = movie.replace(
        struct.pack(">III", 1, 25, 1000), struct.pack(">III", 0xFFFFFFFF, 25, 1000)
    )
    assert crafted != movie
    (tmp_path / "crafted.mp4").write_bytes(crafted)
    facts = clip_facts(tmp_path / "crafted.mp4")
    assert facts is not None and facts.frame_count is None and facts.width == 512


def test_a_clip_with_facts_the_record_cannot_hold_is_still_listed(
    tmp_path: Path,
) -> None:
    digest = "e" * 64
    # A frame duration of one tick at a thousand-fold timescale reads as
    # 24000 fps, which no record admits; the clip still lists, its rate unknown.
    movie = _movie(512, 320, 24, 25).replace(
        struct.pack(">III", 1, 25, 1000), struct.pack(">III", 1, 25, 1)
    )
    (tmp_path / f"{digest}.mp4").write_bytes(movie)
    record = next(
        asset
        for asset in AssetLibrary(tmp_path).report().assets
        if asset.sha256 == digest
    )
    assert record.fps is None and (record.width, record.height) == (512, 320)


def test_the_rate_is_the_duration_covering_the_most_frames(tmp_path: Path) -> None:
    # Two runs of 30 frames at 1000 ticks (24 fps) around one run of 40 at
    # 2000 ticks: 24 fps covers 60 frames and is the clip's rate.
    movie = _movie(512, 320, 24, 100, runs=((30, 1000), (40, 2000), (30, 1000)))
    (tmp_path / "runs.mp4").write_bytes(movie)
    facts = clip_facts(tmp_path / "runs.mp4")
    assert facts is not None and (facts.frame_count, facts.fps) == (100, 24.0)


def test_a_clip_read_before_it_landed_is_read_when_it_does(tmp_path: Path) -> None:
    library = AssetLibrary(tmp_path)
    digest = "f" * 64
    # Asked about before the import lands: nothing to read, and nothing kept.
    assert library.clip(digest) is None
    (tmp_path / f"{digest}.mp4").write_bytes(_movie(640, 384, 24, 49))
    facts = library.clip(digest)
    assert facts is not None and (facts.width, facts.frame_count) == (640, 49)
