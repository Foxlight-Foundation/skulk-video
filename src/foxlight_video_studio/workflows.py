"""Studio-owned LTX contracts; the child never imports the host runtime."""

import re
from typing import Literal, Self, TypeGuard, final, get_args

from pydantic import Field, field_validator, model_validator
from skulk_capability_sdk.contracts import Contract

Pipeline = Literal[
    "distilled_two_stage",
    "dev_two_stage",
    "hq_two_stage",
    "dfr",
    "retake",
    "extend",
    "motion_tracks",
    "inpaint",
]
Decoder = Literal["convolutional", "diffusion"]
ExecutionFeature = Literal[
    "hq_two_stage",
    "dfr",
    "audio_conditioning",
    "retake",
    "extend",
    "prompt_relay",
    "union_control",
    "motion_tracks",
    "inpaint",
]


def legacy_native_features(build: str | None) -> frozenset[ExecutionFeature]:
    """Recover only published native protocols predating Core's feature map.

    These are code identities, not tested hardware. Core 582a3136's
    provisioning/mlx_video.py issued these three builds before publishing
    engine_feature_builds; unfamiliar builds must use the newer metadata.
    """
    if build in (
        "mlx_video@sha256:58523bb6c166dc864730afbd75c047ee8d0a040be9066534f2901931f073d6d6",
        "mlx_video@sha256:89249f099dbc74780bc6a75a1c1fc22571d271e10d9bdec46230790fc1f677a9",
    ):
        return frozenset(
            ("hq_two_stage", "audio_conditioning", "retake", "extend", "prompt_relay")
        )
    if build == (
        "mlx_video@sha256:839dcad5cb57cc6cf1a4215cd3dbd9422d97a2b2d21963dbbc1bf7d8bf14bc89"
    ):
        return frozenset(("hq_two_stage",))
    return frozenset()


def known_pipeline(value: str) -> TypeGuard[Pipeline]:
    """Keep executable requests within this client's implemented vocabulary."""
    return value in get_args(Pipeline)


def known_decoder(value: str) -> TypeGuard[Decoder]:
    """Project only implemented decoders from extensible read-side metadata."""
    return value in get_args(Decoder)


def engine_feature_key(build: str | None) -> str | None:
    """Match Core's issued-code selectors against the actual instance stamp."""
    if build is None:
        return None
    if re.fullmatch(r"mlx_video@sha256:[0-9a-f]{64}", build):
        return build
    match = re.fullmatch(
        r"comfy@([0-9a-f]{40})/torch@[A-Za-z0-9.+_-]+/extension@sha256:([0-9a-f]{64})",
        build,
    )
    return f"comfy@{match[1]}/extension@sha256:{match[2]}" if match else None


@final
class Guidance(Contract):
    """Guidance applied to the guided LTX base stage."""

    video_cfg: float = Field(
        default=3.0,
        ge=1.0,
        le=100.0,
        description="Video classifier-free guidance scale.",
    )
    audio_cfg: float = Field(
        default=7.0,
        ge=1.0,
        le=100.0,
        description="Audio classifier-free guidance scale.",
    )
    stg_scale: float = Field(
        default=0.0,
        ge=0.0,
        le=10.0,
        description="Spatiotemporal guidance scale on the trained block.",
    )
    modality_scale: float = Field(
        default=1.0,
        ge=1.0,
        le=10.0,
        description="Cross-attention guidance between audio and video.",
    )


@final
class WorkflowDefaults(Contract):
    """Published sampling defaults for one workflow on the selected artifact."""

    base_steps: int = Field(ge=1, le=1000)
    sampler: str = Field(min_length=1, max_length=64)
    sampling_stage_steps: tuple[int, ...] = Field(max_length=4)
    guidance: Guidance | None = None


@final
class AudioConditioning(Contract):
    """Use a segment of the attached source audio as generation context."""

    start_seconds: float = Field(default=0.0, ge=0.0, le=120.0)


@final
class Editing(Contract):
    """Regenerate a temporal region, or extend a source video to a total length."""

    operation: Literal["retake", "extend"]
    start_seconds: float | None = Field(default=None, ge=0.0, le=120.0)
    end_seconds: float | None = Field(default=None, gt=0.0, le=121.0)
    regenerate_audio: bool = True

    @model_validator(mode="after")
    def valid_region(self) -> Self:
        """Require an ordered retake region and reject unused extension settings."""
        if self.operation == "retake":
            if (
                self.start_seconds is None
                or self.end_seconds is None
                or self.start_seconds >= self.end_seconds
            ):
                raise ValueError("retake requires start_seconds before end_seconds")
        elif (
            self.start_seconds is not None
            or self.end_seconds is not None
            or not self.regenerate_audio
        ):
            raise ValueError("extend accepts no retake region or audio preservation")
        return self


@final
class PromptSegment(Contract):
    """A scene prompt and its relative share of the generated timeline."""

    prompt: str = Field(min_length=1, max_length=8000)
    length: int = Field(
        ge=1, le=120, description="Relative share of the actual clip timeline."
    )


@final
class PromptRelay(Contract):
    """Ordered scene prompts interpreted by the selected LTX workflow."""

    segments: tuple[PromptSegment, ...] = Field(min_length=2, max_length=8)


@final
class UnionControl(Contract):
    """Steer LTX structure with one aligned clip and the selected Union adapter."""

    guide: Literal["pose", "depth", "edges"] = "edges"
    preprocessed: bool = Field(
        default=False,
        description=(
            "The clip already contains the selected guide; skip RGB preprocessing."
        ),
    )
    adapter_strength: float = Field(default=1.0, gt=0.0, le=2.0)
    guide_strength: float = Field(default=1.0, ge=0.0, le=1.0)


@final
class Inpainting(Contract):
    """Place the complete source clip inside the explicit output canvas."""

    left: int = Field(default=0, ge=0, le=4095)
    top: int = Field(default=0, ge=0, le=4095)


@final
class MotionTracks(Contract):
    """Path influence only; the coordinates remain separately verified media."""

    adapter_strength: float = Field(default=1.0, gt=0.0, le=2.0)
    guide_strength: float = Field(default=1.0, ge=0.0, le=1.0)


class WorkflowSettings(Contract):
    """Family-specific choices, resolved against the selected card before sending."""

    pipeline: Pipeline | None = None
    decoder: Decoder | None = None
    guidance: Guidance | None = None
    negative_prompt: str | None = Field(default=None, max_length=8000)
    temporal_upscalings: Literal[0, 1] = Field(
        default=0,
        description=(
            "DFR temporal x2 passes; one doubles frame density "
            "and playback FPS together."
        ),
    )
    generated_keyframe_interval: int | None = Field(default=None, ge=1, le=1024)
    duration: Literal["fixed", "auto"] = "fixed"
    duration_min_seconds: int | None = Field(
        default=None,
        ge=1,
        le=120,
        description="Automatic duration lower bound; seconds is the maximum.",
    )
    audio_conditioning: AudioConditioning | None = None
    editing: Editing | None = None
    prompt_relay: PromptRelay | None = None
    union_control: UnionControl | None = None
    motion_tracks: MotionTracks | None = None
    inpainting: Inpainting | None = None

    @field_validator("temporal_upscalings", mode="before")
    @classmethod
    def validate_temporal_upscalings(cls, value: object) -> object:
        """Reject booleans and fractions in the explicit temporal-pass count."""
        if type(value) is not int:
            raise ValueError("temporal_upscalings must be integer 0 or 1")
        return value
