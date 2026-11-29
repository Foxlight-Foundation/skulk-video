"""Bounded local trajectory assets; coordinates never enter render parameters."""

from typing import Literal, Self, final

from pydantic import Field, field_validator, model_validator
from skulk_capability_sdk.contracts import Contract

MAX_MOTION_BYTES = 4 * 1024 * 1024


@final
class MotionPoint(Contract):
    """One finite normalized position on the final output canvas."""

    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)


@final
class MotionTrackData(Contract):
    """Version-one media with one position per path per output frame."""

    version: Literal[1]
    frame_count: int = Field(ge=9, le=2881)
    tracks: tuple[tuple[MotionPoint, ...], ...] = Field(min_length=1, max_length=16)

    @field_validator("version", mode="before")
    @classmethod
    def integer_version(cls, value: object) -> object:
        """A boolean cannot masquerade as a contract version."""
        if type(value) is not int:
            raise ValueError("motion track version must be integer one")
        return value

    @model_validator(mode="after")
    def complete_timeline(self) -> Self:
        """Require complete paths on the causal 8n+1 frame grid."""
        if (self.frame_count - 1) % 8 or any(
            len(track) != self.frame_count for track in self.tracks
        ):
            raise ValueError("motion paths must cover the complete 8n+1 timeline")
        return self


def parse_motion_data(content: bytes) -> MotionTrackData:
    """Validate a bounded JSON asset before publication or remote submission."""
    if len(content) > MAX_MOTION_BYTES:
        raise ValueError("motion track data exceeds the 4 MiB bound")
    return MotionTrackData.model_validate_json(content)
