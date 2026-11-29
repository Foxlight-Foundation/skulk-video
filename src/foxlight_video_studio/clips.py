"""What a library clip is, read from its MP4 container's index alone.

LTX edits a source clip in place: a retake regenerates part of it, an
extension continues it, inpainting paints around it. Each needs the clip's
frame rate, frame count and size to match what the plan renders, and Core
only finds out after the clip has been uploaded to the host. Reading them
here lets the page show them, set the shot from them, and refuse a mismatch
before anything is sent.

Only the container's index is read: the movie box (`moov`) and, inside the
video track, the track header, the media header and the sample-time table.
No frame is decoded. The file is opened the way every other library read
is: no link followed, this user's regular file only, and the index read
within a bound. Anything unrecognised is unknown, never an error: a clip
with no facts can still be attached, and Core remains the final check.
"""

import os
import stat
import struct
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Final

MAX_INDEX_BYTES: Final = 32 * 1024 * 1024
"""The largest movie index read; a long camera clip's stays far inside it."""

MAX_TOP_BOXES: Final = 64
"""Top-level boxes walked looking for the index."""

MAX_TIMING_ENTRIES: Final = 100_000
"""Sample-time entries read at most; a constant-rate clip has one, and an
hour of variable-rate video stays inside this."""


@dataclass(frozen=True)
class ClipFacts:
    """A clip's displayed size and timing, as its container records them."""

    width: int
    height: int
    fps: float | None
    """Frames per second from the most common frame duration; None when the
    table gives none."""
    frame_count: int | None
    seconds: float | None


def _boxes(
    data: bytes, start: int = 0, end: int | None = None
) -> Iterator[tuple[bytes, int, int]]:
    """Each box in `data[start:end]` as (type, body start, body end)."""
    position = start
    limit = len(data) if end is None else end
    while position + 8 <= limit:
        size, kind = struct.unpack_from(">I4s", data, position)
        header = 8
        if size == 1:
            if position + 16 > limit:
                return
            size = struct.unpack_from(">Q", data, position + 8)[0]
            header = 16
        elif size == 0:
            size = limit - position
        if size < header or position + size > limit:
            return
        yield kind, position + header, position + size
        position += size


def _child(data: bytes, start: int, end: int, kind: bytes) -> tuple[int, int] | None:
    return next(
        ((body, stop) for name, body, stop in _boxes(data, start, end) if name == kind),
        None,
    )


def _track(data: bytes, start: int, end: int) -> ClipFacts | None:
    """The facts of one `trak`, when it is a video track."""
    mdia = _child(data, start, end, b"mdia")
    tkhd = _child(data, start, end, b"tkhd")
    if mdia is None or tkhd is None:
        return None
    hdlr = _child(data, *mdia, b"hdlr")
    if hdlr is None or data[hdlr[0] + 8 : hdlr[0] + 12] != b"vide":
        return None
    version = data[tkhd[0]]
    # The matrix, then 16.16 width and height, close the track header; the
    # fields before them are four bytes wider in version 1.
    matrix = tkhd[0] + (52 if version == 1 else 40)
    if matrix + 44 > tkhd[1]:
        return None
    b = struct.unpack_from(">i", data, matrix + 4)[0]
    width, height = (
        value >> 16 for value in struct.unpack_from(">II", data, matrix + 36)
    )
    if b != 0:
        # A quarter turn in the matrix: the clip is shown on its side.
        width, height = height, width
    if width <= 0 or height <= 0:
        return None
    timescale = duration = 0
    mdhd = _child(data, *mdia, b"mdhd")
    if mdhd is not None:
        if data[mdhd[0]] == 1 and mdhd[0] + 32 <= mdhd[1]:
            timescale, duration = struct.unpack_from(">IQ", data, mdhd[0] + 20)
        elif mdhd[0] + 20 <= mdhd[1]:
            timescale, duration = struct.unpack_from(">II", data, mdhd[0] + 12)
    frames: int | None = None
    fps: float | None = None
    minf = _child(data, *mdia, b"minf")
    stbl = None if minf is None else _child(data, *minf, b"stbl")
    stts = None if stbl is None else _child(data, *stbl, b"stts")
    if stts is not None and stts[0] + 8 <= stts[1]:
        declared = struct.unpack_from(">I", data, stts[0] + 4)[0]
        # The count is the file's claim. A table the box does not hold in
        # full, or longer than any real clip needs, is not summed in part: a
        # prefix would publish a frame count and rate the clip does not have,
        # so its timing stays unknown. A table that is read is summed as it
        # is read, so a crafted one cannot loop or fill memory.
        held = (stts[1] - stts[0] - 8) // 8
        count = declared if declared <= min(held, MAX_TIMING_ENTRIES) else 0
        table = memoryview(data)[stts[0] + 8 : stts[0] + 8 + count * 8]
        total = 0
        # A duration can recur in runs apart from each other; the rate is the
        # one covering the most frames in all, not the longest single run.
        covered: dict[int, int] = {}
        for samples, ticks in struct.iter_unpack(">II", table):
            total += samples
            covered[ticks] = covered.get(ticks, 0) + samples
        delta = max(covered, key=lambda ticks: covered[ticks]) if covered else 0
        if total > 0:
            frames = total
            if timescale > 0 and delta > 0:
                fps = round(timescale / delta, 3)
    return ClipFacts(
        width=width,
        height=height,
        fps=fps,
        frame_count=frames or None,
        seconds=round(duration / timescale, 3)
        if timescale > 0 and duration > 0
        else None,
    )


def facts_from_index(movie: bytes) -> ClipFacts | None:
    """The first video track's facts in a movie box's body, if it has one."""
    for kind, body, end in _boxes(movie):
        if kind == b"trak":
            facts = _track(movie, body, end)
            if facts is not None:
                return facts
    return None


def clip_facts(path: Path) -> ClipFacts | None:
    """The facts of the MP4 at `path`, or None when they cannot be read."""
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        return None
    try:
        info = os.fstat(descriptor)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid():
            return None
        position = 0
        for _ in range(MAX_TOP_BOXES):
            header = os.pread(descriptor, 16, position)
            if len(header) < 8:
                return None
            size, kind = struct.unpack_from(">I4s", header)
            skip = 8
            if size == 1 and len(header) == 16:
                size = struct.unpack_from(">Q", header, 8)[0]
                skip = 16
            elif size == 0:
                size = info.st_size - position
            if size < skip:
                return None
            if kind == b"moov":
                length = size - skip
                if length > MAX_INDEX_BYTES:
                    return None
                movie = os.pread(descriptor, length, position + skip)
                return facts_from_index(movie) if len(movie) == length else None
            position += size
        return None
    except (OSError, ValueError, IndexError, OverflowError, struct.error):
        # A file that only looks like a movie (a cut box, a field past its
        # body, a length past any offset) has unknown facts; it must not take
        # the library listing down with it.
        return None
    finally:
        os.close(descriptor)
