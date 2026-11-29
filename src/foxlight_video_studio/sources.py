"""Whether an LTX shot's source media fits what the plan renders.

A retake, an extension or an inpainting renders from a source clip, and
Core checks that clip against the output only on the host, after it has
been uploaded: the clip must run at the card's frame rate, have the frame
count the length renders (a retake or an inpainting) or fewer (an
extension), match the frame size (a retake or an extension) or fit inside
it (an inpainting). An inpainting's opening image must be the frame size
exactly, and motion paths must cover every output frame. The page reads
these facts from the library, so the plan can say in one sentence what to
change before anything is sent. A fact the library could not read is
unknown, never a refusal: Core remains the final check.
"""

import math
import os
import stat
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Final

from .clips import ClipFacts
from .contracts import STEERING_ROLES, AssetKind, RenderRequest
from .motion_data import MAX_MOTION_BYTES, parse_motion_data
from .skulk_api import ReferenceLimits
from .workflows import WorkflowSettings

GRID: Final = 8
"""LTX frame counts are a multiple of eight plus one."""


@dataclass(frozen=True)
class MediaFacts:
    """What the library knows about a shot's attachments, by digest."""

    clips: Mapping[str, ClipFacts] = field(default_factory=dict[str, ClipFacts])
    images: Mapping[str, tuple[int, int]] = field(
        default_factory=dict[str, tuple[int, int]]
    )
    motion_frames: Mapping[str, int] = field(default_factory=dict[str, int])
    kinds: Mapping[str, AssetKind] = field(default_factory=dict[str, AssetKind])


def gather_media(
    request: RenderRequest,
    clip_of: Callable[[str], ClipFacts | None],
    image_of: Callable[[str], tuple[int, int] | None],
    motion_of: Callable[[str], int | None],
    kinds_of: Callable[[list[str]], Mapping[str, AssetKind]],
) -> MediaFacts:
    """Read the facts of the attachments the source and limit checks need, once."""
    clips: dict[str, ClipFacts] = {}
    images: dict[str, tuple[int, int]] = {}
    motion: dict[str, int] = {}
    for reference in request.references:
        digest = reference.asset_sha256
        if reference.role == "source":
            facts = clip_of(digest)
            if facts is not None:
                clips[digest] = facts
        elif reference.role == "first_frame" and request.inpainting is not None:
            shape = image_of(digest)
            if shape is not None:
                images[digest] = shape
        elif reference.role == "motion_tracks":
            frames = motion_of(digest)
            if frames is not None:
                motion[digest] = frames
    kinds: Mapping[str, AssetKind] = (
        kinds_of(list({reference.asset_sha256 for reference in request.references}))
        if request.references
        else {}
    )
    return MediaFacts(
        clips=clips, images=images, motion_frames=motion, kinds=dict(kinds)
    )


def motion_frame_count(directory: Path, sha256: str) -> int | None:
    """The frame count a library motion-path file covers, or None."""
    try:
        descriptor = os.open(
            directory / f"{sha256}.json", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
        )
    except OSError:
        return None
    try:
        info = os.fstat(descriptor)
        if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_MOTION_BYTES:
            return None
        return parse_motion_data(os.read(descriptor, MAX_MOTION_BYTES)).frame_count
    except (OSError, ValueError):
        return None
    finally:
        os.close(descriptor)


def _seconds_for(frames: int, fps: int) -> int | None:
    """The whole-second length that renders exactly `frames`, if one does."""
    return (frames - 1) // fps if frames > 1 and (frames - 1) % fps == 0 else None


def _length_advice(frames: int, fps: int, what: str) -> str:
    """How to make a clip of `frames` the whole output."""
    seconds = _seconds_for(frames, fps)
    if seconds is not None:
        return (
            f"The source clip has {frames} frames ({seconds} s); "
            f"set the length to {seconds} s"
        )
    examples = ", ".join(str(n * fps + 1) for n in (1, 2, 3, 4, 5))
    return (
        f"{what} needs a source clip that lasts a whole number of seconds at "
        f"{fps} fps plus one frame ({examples} frames); this clip has {frames}"
    )


def source_refusal(
    request: RenderRequest,
    workflow: WorkflowSettings,
    *,
    fps: int,
    width: int,
    height: int,
    frames: int,
    media: MediaFacts,
) -> str | None:
    """The one sentence that says what to change, or None when it fits.

    Args:
        request: The shot, with its attachments.
        workflow: The resolved LTX workflow.
        fps: The card's frame rate.
        width: The planned frame width.
        height: The planned frame height.
        frames: The planned output frame count, before temporal upscaling.
        media: What the library knows about the attachments.
    """
    source = next(
        (
            media.clips[reference.asset_sha256]
            for reference in request.references
            if reference.role == "source" and reference.asset_sha256 in media.clips
        ),
        None,
    )
    editing = workflow.editing.operation if workflow.editing is not None else None
    inpainting = workflow.inpainting
    if source is not None and (editing is not None or inpainting is not None):
        what = (
            "A retake"
            if editing == "retake"
            else "An extension"
            if editing == "extend"
            else "Inpainting"
        )
        if source.fps is not None and abs(source.fps - fps) > 0.01:
            return (
                f"The source clip runs at {source.fps:g} fps; this card renders "
                f"{fps} fps. Re-export the clip at {fps} fps"
            )
        if editing is not None and (source.width, source.height) != (width, height):
            if source.width % 64 or source.height % 64:
                return (
                    f"{what} renders at the source clip's own size, which must be a "
                    f"multiple of 64 pixels each way; this clip is "
                    f"{source.width}×{source.height}"
                )
            return (
                f"The source clip is {source.width}×{source.height}; set the frame "
                f"size to {source.width}x{source.height}"
            )
        count = source.frame_count
        if count is not None:
            if editing == "extend":
                if (count - 1) % GRID:
                    return (
                        "An extension needs a source clip whose frame count is a "
                        f"multiple of {GRID} plus one (such as 25, 49 or 97); this "
                        f"clip has {count}"
                    )
                if count >= frames:
                    longer = math.floor((count - 1) / fps) + 1
                    return (
                        f"An extension must be longer than its source clip, which "
                        f"has {count} frames; set the length to {longer} s or more"
                    )
            elif count != frames:
                return _length_advice(count, fps, what)
        if inpainting is not None:
            left, top = inpainting.left or 0, inpainting.top or 0
            if left + source.width > width or top + source.height > height:
                return (
                    f"The source clip ({source.width}×{source.height}) does not fit "
                    f"the {width}×{height} frame at {left}, {top} px; make the frame "
                    "larger or move the clip"
                )
    if inpainting is not None:
        for reference in request.references:
            shape = media.images.get(reference.asset_sha256)
            if (
                reference.role == "first_frame"
                and shape is not None
                and shape
                != (
                    width,
                    height,
                )
            ):
                return (
                    f"The opening image is {shape[0]}×{shape[1]}; it must be exactly "
                    f"the frame size, {width}×{height}"
                )
    if workflow.motion_tracks is not None:
        for reference in request.references:
            covered = media.motion_frames.get(reference.asset_sha256)
            if reference.role == "motion_tracks" and covered is not None:
                if covered != frames:
                    seconds = _seconds_for(covered, fps)
                    fix = (
                        f"set the length to {seconds} s"
                        if seconds is not None
                        else "draw the paths again for this length"
                    )
                    return (
                        f"The motion paths cover {covered} frames, but this length "
                        f"renders {frames}; {fix}"
                    )
    return None


_KIND_NOUNS: Final[dict[AssetKind, str]] = {
    "image": "picture",
    "video": "clip",
    "audio": "sound",
}


def _counted(count: int, noun: str) -> str:
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def _over(limit: int, count: int, noun: str) -> str:
    if limit == 0:
        return (
            f"This card takes no {noun}s; remove the "
            f"{_counted(count, noun)} this shot has"
        )
    return (
        f"This card takes at most {_counted(limit, noun)}; this shot has "
        f"{count}, so remove {count - limit}"
    )


def reference_limit_refusal(
    request: RenderRequest,
    limits: ReferenceLimits,
    kinds: Mapping[str, AssetKind],
) -> str | None:
    """The sentence that says which attachments to remove, or None when they fit.

    Counted the way Core counts at create: every attachment except a guide
    clip, a mask, an inpainting source and motion paths, with a retake's
    or an extension's source clip counted as a clip. A keyframe is always a
    picture; any other attachment the library cannot name counts toward the
    total only.
    """
    counts: dict[AssetKind, int] = {"image": 0, "video": 0, "audio": 0}
    total = 0
    for reference in request.references:
        if reference.role in STEERING_ROLES and not (
            reference.role == "source" and request.editing is not None
        ):
            continue
        total += 1
        kind: AssetKind | None = kinds.get(reference.asset_sha256)
        if reference.role in ("first_frame", "last_frame", "keyframe"):
            kind = "image"
        elif reference.role == "source":
            kind = "video"
        if kind is not None and kind in counts:
            counts[kind] += 1
    bounds: tuple[tuple[AssetKind, int], ...] = (
        ("image", limits.max_images),
        ("video", limits.max_videos),
        ("audio", limits.max_audio_clips),
    )
    for counted, limit in bounds:
        if counts[counted] > limit:
            return _over(limit, counts[counted], _KIND_NOUNS[counted])
    if limits.max_files is not None and total > limits.max_files:
        return _over(limits.max_files, total, "attachment")
    return None
