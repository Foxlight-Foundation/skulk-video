"""The H3 qualification harness: the plan's cells, its anchors, and a runner.

Implements ``docs/h3-qualification-plan.md`` at A0-v1 for every block. Blocks
5 and 6 send the ControlNet's ``control``, ``mask`` and ``source_video`` parts,
which only a Skulk build carrying ``initiative/video-controlnet`` accepts.
Every cell is a render on Skulk's ``/v1/videos``. The runner submits it, waits
for it, keeps the clip and its thumbnail, and appends one CSV row that
records both what the cell asked for and what the host says it ran with. A
value the cell leaves to the adapter or the card is only known from that
record, and a cell whose record disagrees with its request is marked rather
than trusted.

A session is ``A0 · cells · A0``: the anchor renders open and close it, so
results from different sessions combine only when their anchors agree. The
runner is resumable: a cell already recorded for the session is not run
again, and the closing anchor runs only once every requested cell has.

This is an operator research tool, not an SDK child or a first-run setup.
Unlike the capability, it may change H3 placements when a requested session
requires it. Do not copy that behavior into descriptor handlers. Planning
cells offline is different from running them on an explicitly chosen fleet.
The plan is historical; recorded timings and fixture tests are not a claim
of perceptual qualification for every engine setting.

Commands::

    python tools/qualify.py plan --block 1         # the cells, and their cost
    python tools/qualify.py run --api URL --session S --block 1 --clips DIR
    python tools/qualify.py confirm --api URL --session S --cell b1-beta-P1 --clips DIR
    python tools/qualify.py anchors                # do the sessions agree?
    python tools/qualify.py sigmas --comfy DIR     # the schedules that ran
    python tools/qualify.py ssim --session S ...   # Block 6: did the rest stay?
    python tools/qualify.py ltx-plan --model CARD # separate LTX baseline
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import dataclasses
import hashlib
import importlib
import sys
import time
from collections.abc import Awaitable, Callable, Iterable, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import TYPE_CHECKING, Final, Literal, cast

if TYPE_CHECKING:
    # The network side is imported only where it runs, so `sigmas` works
    # under the ComfyUI runtime's Python, which carries neither httpx nor
    # the Studio's client.
    import httpx
    import numpy
    from numpy.typing import NDArray
    from pydantic import JsonValue

    from foxlight_video_studio.skulk_api import Job, JobEngine, SkulkApi

PLAN_VERSION: Final = "A0-v1"
ROOT: Final = Path(__file__).resolve().parents[1]
QUALIFICATION: Final = ROOT / "docs" / "qualification"
PROMPTS: Final = QUALIFICATION / "prompts"
PROMPT_DIGESTS: Final = QUALIFICATION / "prompts.sha256"
RESULTS: Final = QUALIFICATION / "results.csv"
ANCHORS: Final = QUALIFICATION / "anchors.csv"
SIGMAS: Final = QUALIFICATION / "sigmas.csv"
SSIM: Final = QUALIFICATION / "ssim.csv"

FL2VA_CARD: Final = "Comfy-Org/MiniMax-H3-FL2VA-comfy-int8"
REF2VA_CARD: Final = "Comfy-Org/MiniMax-H3-Ref2VA-comfy-int8"
FULL: Final = "1344x768"
"""The trained canvas: the anchor's, and every confirmation cell's."""
DRAFT: Final = "864x480"
"""The draft canvas the matrices run at (0.41 MP); winners are confirmed at full."""

PromptName = Literal["P1", "P2", "P3", "P3r-face", "P3r-face-clip"]
Mode = Literal["t2va", "fl2va", "ref2va"]
Fidelity = Literal["match", "max"]
MediaName = Literal[
    "face",
    "clip",
    "canny",
    "depth",
    "pose",
    "shapes",
    "mask-small",
    "mask-large",
    "mask-moving",
    "source",
]
"""The media a session supplies, each from its own command-line flag."""
ControlSource = Literal["canny", "depth", "pose", "shapes"]
MaskName = Literal["mask-small", "mask-large", "mask-moving"]

SCHEDULERS: Final = (
    "simple",
    "normal",
    "sgm_uniform",
    "beta",
    "kl_optimal",
    "linear_quadratic",
    "karras",
    "exponential",
    "ddim_uniform",
)
DISTILLED_SCHEDULERS: Final = (
    "simple",
    "normal",
    "beta",
    "kl_optimal",
    "linear_quadratic",
)
SAMPLERS: Final = (
    "res_multistep",
    "euler",
    "dpmpp_2m",
    "dpmpp_3m_sde",
    "ipndm",
    "deis",
    "heun",
    "dpmpp_2s_ancestral",
)
TWO_EVALUATION_SAMPLERS: Final = frozenset({"heun", "dpmpp_2s_ancestral"})
"""Samplers that call the model twice per step, so a step costs double."""
DISTILLED_ADAPTERS: Final = (("turbo_fl2v_8step", 8), ("turbo_fl2v_4step_768p", 4))
VIDEO_SHIFTS: Final = (6.0, 9.0, 12.0, 16.0)
AUDIO_SHIFTS: Final = (2.0, 3.0, 5.0)

SECONDS_PER_STEP_AT_REFERENCE: Final = 23.0
"""The Studio estimator's CUDA figure at 768x768, for pricing a plan only.

Block 0 exists to replace it; the plan's own table calls every number here an
order of magnitude."""
STAGING_SECONDS: Final = 180
REFERENCE_PIXELS: Final = 768 * 768
POLL_SECONDS: Final = 10.0
RENDER_TIMEOUT_SECONDS: Final = 3 * 3600
PLACE_TIMEOUT_SECONDS: Final = 30 * 60
H3_FPS: Final = 24
H3_FRAME_GRID: Final = (17, 5)
"""H3 renders 17k + 5 frames; a length rounds up onto that grid."""


@dataclass(frozen=True)
class Cell:
    """One render of the plan: every factor it sets, and nothing it leaves."""

    block: str
    """`A0` for an anchor, else the block's number."""
    cell_id: str
    prompt: PromptName
    model: str
    mode: Mode
    size: str
    seconds: int
    steps: int
    adapter: str | None
    sampler: str
    scheduler: str
    video_shift: float | None
    """None leaves the shift to the adapter or the card; the record says which ran."""
    audio_shift: float | None
    seed: int
    reference_fidelity: Fidelity | None = None
    references: tuple[MediaName, ...] = ()
    """Media attached as ``reference`` parts, in order."""
    control: ControlSource | None = None
    """The control clip the ControlNet follows (Block 5)."""
    mask: MaskName | None = None
    """The mask whose white is regenerated (Block 6)."""
    source: bool = False
    """Attach the session's source clip behind the mask (Block 6)."""
    control_strength: float | None = None
    control_start: float | None = None
    control_end: float | None = None
    cold: bool = False
    """Re-place the card first, so the render pays a cold engine's staging."""

    def body(self, prompt_text: str) -> dict[str, JsonValue]:
        """The ``/v1/videos`` fields that set exactly this cell's factors."""
        fields: dict[str, JsonValue] = {
            "model": self.model,
            "prompt": prompt_text,
            "mode": self.mode,
            "size": self.size,
            "seconds": self.seconds,
            "steps": self.steps,
            "seed": self.seed,
            "sampler": self.sampler,
            "scheduler": self.scheduler,
            "audio": True,
        }
        if self.adapter is not None:
            fields["lora"] = self.adapter
        if self.video_shift is not None:
            fields["video_shift"] = self.video_shift
        if self.audio_shift is not None:
            fields["audio_shift"] = self.audio_shift
        if self.reference_fidelity is not None:
            fields["reference_fidelity"] = self.reference_fidelity
        if self.control_strength is not None:
            fields["control_strength"] = self.control_strength
        if self.control_start is not None:
            fields["control_start"] = self.control_start
        if self.control_end is not None:
            fields["control_end"] = self.control_end
        return fields

    def parts(self) -> list[tuple[str, MediaName]]:
        """The file parts this cell attaches: each form field and its media."""
        parts: list[tuple[str, MediaName]] = [
            ("reference", name) for name in self.references
        ]
        if self.control is not None:
            parts.append(("control", self.control))
        if self.mask is not None:
            parts.append(("mask", self.mask))
            if self.source:
                parts.append(("source_video", "source"))
        return parts

    def control_inputs(self) -> tuple[str, ...]:
        """The ControlNet inputs the host should record, in its role order."""
        inputs: list[str] = []
        if self.control is not None:
            inputs.append("control")
        if self.mask is not None:
            inputs.append("mask")
            if self.source:
                inputs.append("source")
        return tuple(inputs)

    def frames(self) -> int:
        """The frame count the length renders at, on H3's 17k + 5 grid at 24 fps.

        This is the host's own rounding (the plan's A0 is 5 s, 124 frames),
        so a record that disagrees names a clip of another length.
        """
        multiple, offset = H3_FRAME_GRID
        wanted = self.seconds * H3_FPS
        return max(1, -(-(wanted - offset) // multiple)) * multiple + offset

    def pixels(self) -> int:
        """The canvas area in pixels."""
        width, height = (int(part) for part in self.size.split("x"))
        return width * height

    def estimated_seconds(self) -> int:
        """The Studio estimator's figure, doubled for a 2-evaluation sampler."""
        evaluations = 2 if self.sampler in TWO_EVALUATION_SAMPLERS else 1
        per_step = SECONDS_PER_STEP_AT_REFERENCE * self.pixels() / REFERENCE_PIXELS
        return int(STAGING_SECONDS + self.steps * per_step * evaluations)


A0: Final = Cell(
    block="A0",
    cell_id="a0",
    prompt="P1",
    model=FL2VA_CARD,
    mode="t2va",
    size=FULL,
    seconds=5,
    steps=8,
    adapter="turbo_fl2v_8step",
    sampler="res_multistep",
    scheduler="simple",
    video_shift=12.0,
    audio_shift=3.0,
    seed=42,
)
"""The anchor cell, fixed for the life of the plan (A0-v1)."""


def block0() -> tuple[Cell, ...]:
    """Instrument first: A0 five times warm in one process, five times cold.

    ComfyUI caches every node's output by its inputs, so A0 submitted again
    in the same process comes back from that cache in about two seconds and
    measures nothing. Each warm render therefore draws its own seed: the noise
    changes and the sampler runs, while the loaders and the text encoding are
    served from the cache, which is exactly the staged state the warm half
    measures. The cold half re-places the card, so every cold render starts
    from a fresh process and an empty cache.
    """
    warm = tuple(
        replace(A0, block="0", cell_id=f"b0-warm-{index}", seed=A0.seed + index)
        for index in range(1, 6)
    )
    cold = tuple(
        replace(A0, block="0", cell_id=f"b0-cold-{index}", cold=True)
        for index in range(1, 6)
    )
    return warm + cold


def block1() -> tuple[Cell, ...]:
    """Every scheduler at full quality: no adapter, 20 steps, else A0."""
    return tuple(
        replace(
            A0,
            block="1",
            cell_id=f"b1-{scheduler}-{prompt}",
            prompt=prompt,
            size=DRAFT,
            adapter=None,
            steps=20,
            scheduler=scheduler,
        )
        for prompt in ("P1", "P2", "P3")
        for scheduler in SCHEDULERS
    )


def block2() -> tuple[Cell, ...]:
    """Schedulers under each distilled adapter, at the shifts the adapter carries."""
    return tuple(
        replace(
            A0,
            block="2",
            cell_id=f"b2-{scheduler}-{steps}step-{prompt}",
            prompt=prompt,
            size=DRAFT,
            adapter=adapter,
            steps=steps,
            scheduler=scheduler,
            video_shift=None,
            audio_shift=None,
        )
        for prompt in ("P1", "P2", "P3")
        for adapter, steps in DISTILLED_ADAPTERS
        for scheduler in DISTILLED_SCHEDULERS
    )


def block3(scheduler: str = "simple") -> tuple[Cell, ...]:
    """Every curated sampler at 20 steps with no adapter, on Block 1's winner."""
    return tuple(
        replace(
            A0,
            block="3",
            cell_id=f"b3-{sampler}-{prompt}",
            prompt=prompt,
            size=DRAFT,
            adapter=None,
            steps=20,
            sampler=sampler,
            scheduler=scheduler,
        )
        for prompt in ("P1", "P2", "P3")
        for sampler in SAMPLERS
    )


def block4() -> tuple[Cell, ...]:
    """The shift grid on the 8-step turbo; P3 carries the audio question."""
    return tuple(
        replace(
            A0,
            block="4",
            cell_id=f"b4-v{video:g}-a{audio:g}-{prompt}",
            prompt=prompt,
            size=DRAFT,
            video_shift=video,
            audio_shift=audio,
        )
        for prompt in ("P1", "P3")
        for video in VIDEO_SHIFTS
        for audio in AUDIO_SHIFTS
    )


def block7() -> tuple[Cell, ...]:
    """Reference fidelity on the reference card, at full quality.

    The reference-specific prompt names exactly the references attached, so
    the face-plus-clip cells use the variant that defines the clip.
    """
    cells: list[Cell] = []
    for references in (("face",), ("face", "clip")):
        for base in ("P3", "ref"):
            prompt: PromptName = (
                "P3"
                if base == "P3"
                else ("P3r-face" if references == ("face",) else "P3r-face-clip")
            )
            for fidelity in ("match", "max"):
                cells.append(
                    replace(
                        A0,
                        block="7",
                        cell_id=f"b7-{fidelity}-{'-'.join(references)}-{prompt}",
                        prompt=prompt,
                        model=REF2VA_CARD,
                        mode="ref2va",
                        size=DRAFT,
                        adapter=None,
                        steps=20,
                        video_shift=None,
                        audio_shift=None,
                        reference_fidelity=fidelity,
                        references=references,
                    )
                )
    return tuple(cells)


CONTROL_STRENGTHS: Final = (0.4, 0.7, 1.0)
CONTROL_WINDOWS: Final = ((0.0, 1.0), (0.0, 0.5), (0.2, 0.8))
CONTROL_SOURCES: Final[tuple[ControlSource, ...]] = ("canny", "depth", "pose", "shapes")
MASKS: Final[tuple[MaskName, ...]] = ("mask-small", "mask-large", "mask-moving")


def block5() -> tuple[Cell, ...]:
    """The Fun ControlNet on structure: strength, window, and control source.

    The canny, depth and pose clips are derived from one real clip, the
    session's P3 render, so the prompt is P3; the synthetic moving shape is
    the stress case. Full quality, no adapter, the card's shifts.
    """
    return tuple(
        replace(
            A0,
            block="5",
            cell_id=f"b5-{source}-s{strength:g}-w{start:g}-{end:g}",
            prompt="P3",
            size=DRAFT,
            adapter=None,
            steps=20,
            video_shift=None,
            audio_shift=None,
            control=source,
            control_strength=strength,
            control_start=start,
            control_end=end,
        )
        for source in CONTROL_SOURCES
        for strength in CONTROL_STRENGTHS
        for start, end in CONTROL_WINDOWS
    )


def block6() -> tuple[Cell, ...]:
    """Masked regeneration: three masks, with and without the clip behind them.

    The source clip is an earlier A0 render, so "keep everything but this" is
    literally what is tested; strength is held at 1.0 over the whole
    schedule. ``qualify.py ssim`` then measures whether the unmasked region
    came back unchanged.
    """
    return tuple(
        replace(
            A0,
            block="6",
            cell_id=f"b6-{mask}-{'source' if source else 'empty'}-{prompt}",
            prompt=prompt,
            size=DRAFT,
            adapter=None,
            steps=20,
            video_shift=None,
            audio_shift=None,
            mask=mask,
            source=source,
            control_strength=1.0,
        )
        for prompt in ("P1", "P3")
        for mask in MASKS
        for source in (True, False)
    )


BLOCKS: Final[dict[str, Callable[[], tuple[Cell, ...]]]] = {
    "0": block0,
    "1": block1,
    "2": block2,
    "3": block3,
    "4": block4,
    "5": block5,
    "6": block6,
    "7": block7,
}


def full_canvas(cell: Cell) -> Cell:
    """A draft cell confirmed at the trained canvas, under its own id."""
    return replace(cell, cell_id=f"{cell.cell_id}-full", size=FULL)


def find_cell(cell_id: str, scheduler: str = "simple") -> Cell:
    """A cell of any block by its id; a confirmation id names its draft."""
    base = cell_id.removesuffix("-full")
    for name, cells in BLOCKS.items():
        for cell in block3(scheduler) if name == "3" else cells():
            if cell.cell_id == base:
                return full_canvas(cell) if cell_id.endswith("-full") else cell
    raise KeyError(f"no cell {cell_id} in the plan")


def prompt_text(name: PromptName) -> str:
    """A prompt of the fixed set, refused if it no longer matches its recorded digest.

    The plan's prompts are never edited: an edit is a new plan version, and a
    silent one would make every later cell incomparable with every earlier.
    """
    digests: dict[str, str] = {}
    for line in PROMPT_DIGESTS.read_text().splitlines():
        digest, _, file_name = line.partition("  ")
        if file_name:
            digests[file_name.strip()] = digest.strip()
    data = (PROMPTS / f"{name}.txt").read_bytes()
    recorded = digests.get(f"{name}.txt")
    if recorded is None or hashlib.sha256(data).hexdigest() != recorded:
        raise ValueError(
            f"prompt {name} does not match its recorded digest; "
            "a changed prompt is a new plan version"
        )
    return data.decode()


RESULT_COLUMNS: Final = (
    "plan_version",
    "session",
    "block",
    "cell_id",
    "prompt",
    "model",
    "mode",
    "size",
    "seconds",
    "steps",
    "adapter",
    "sampler",
    "scheduler",
    "video_shift",
    "audio_shift",
    "reference_fidelity",
    "references",
    "control",
    "mask",
    "control_strength",
    "control_start",
    "control_end",
    "seed",
    "cold",
    "job_id",
    "finished_at",
    "wall_seconds",
    "generation_seconds",
    "seconds_per_step",
    "peak_memory_bytes",
    "output_sha256",
    "clip",
    "thumbnail",
    "ran_sampler",
    "ran_scheduler",
    "ran_steps",
    "ran_seed",
    "ran_adapter",
    "ran_adapter_strength",
    "ran_video_shift",
    "ran_audio_shift",
    "shift_ratio",
    "ran_width",
    "ran_height",
    "ran_frames",
    "ran_reference_fidelity",
    "ran_control_inputs",
    "ran_control_strength",
    "ran_control_start",
    "ran_control_end",
    "engine_match",
    "observation",
)
ANCHOR_COLUMNS: Final = (
    "plan_version",
    "session",
    "position",
    "job_id",
    "finished_at",
    "wall_seconds",
    "generation_seconds",
    "seconds_per_step",
    "peak_memory_bytes",
    "output_sha256",
    "clip",
    "thumbnail",
)


def _text(value: object) -> str:
    return (
        ""
        if value is None
        else f"{value:g}"
        if isinstance(value, float)
        else str(value)
    )


def served_from_cache(stats_seconds_per_step: float | None) -> bool:
    """Whether the engine answered from its cache instead of rendering.

    A render ComfyUI served from its node cache reports no sampling at all;
    it is the output of an earlier identical prompt, not a measurement.
    """
    return stats_seconds_per_step is not None and stats_seconds_per_step <= 0


def engine_mismatches(cell: Cell, engine: JobEngine | None) -> list[str]:
    """Where the host's record of the render differs from what the cell set.

    A factor the cell leaves to the adapter or the card is not compared; it is
    recorded as whatever ran. A host that records nothing cannot vouch for
    the cell at all, which is itself a mismatch.
    """
    if engine is None:
        return ["the host recorded no engine settings"]
    width, height = (int(part) for part in cell.size.split("x"))
    wanted: list[tuple[str, object, object]] = [
        ("sampler", cell.sampler, engine.sampler),
        ("scheduler", cell.scheduler, engine.scheduler),
        ("steps", cell.steps, engine.steps),
        # Every cell fixes the seed so cells compare; a substituted one
        # would confound the whole matrix.
        ("seed", cell.seed, engine.seed),
        ("adapter", cell.adapter, engine.adapter),
        ("width", width, engine.width),
        ("height", height, engine.height),
        # Every block holds the clip length fixed, because per-step time grows
        # with it; a render of another length is not the cell.
        ("frame_count", cell.frames(), engine.frame_count),
    ]
    if cell.video_shift is not None:
        wanted.append(("video_shift", cell.video_shift, engine.video_shift))
    if cell.audio_shift is not None:
        wanted.append(("audio_shift", cell.audio_shift, engine.audio_shift))
    if cell.reference_fidelity is not None:
        wanted.append(
            ("reference_fidelity", cell.reference_fidelity, engine.reference_fidelity)
        )
    # A ControlNet the host did not apply leaves an ordinary render that
    # looks like a finding; the record must name the inputs it read.
    wanted.append(
        (
            "control_inputs",
            "+".join(cell.control_inputs()),
            "+".join(engine.control_inputs),
        )
    )
    if cell.control_strength is not None:
        wanted.append(
            ("control_strength", cell.control_strength, engine.control_strength)
        )
    if cell.control_inputs():
        wanted.append(
            ("control_start", cell.control_start or 0.0, engine.control_start)
        )
        wanted.append(
            (
                "control_end",
                1.0 if cell.control_end is None else cell.control_end,
                engine.control_end,
            )
        )
    return [
        f"{name} {_text(ran)} != {_text(asked)}"
        for name, asked, ran in wanted
        if ran != asked
    ]


@dataclass(frozen=True)
class Rendered:
    """A finished cell: the job, its timings, and the files kept."""

    job: Job
    wall_seconds: float
    finished_at: int
    output_sha256: str
    clip: Path
    thumbnail: Path | None


def result_row(
    session: str, cell: Cell, rendered: Rendered, clips: Path
) -> dict[str, str]:
    """One results row: every factor asked for, and everything the host recorded."""
    stats = rendered.job.stats
    engine = stats.engine if stats is not None else None
    ratio = (
        engine.video_shift / engine.audio_shift
        if engine is not None
        and engine.video_shift is not None
        and engine.audio_shift not in (None, 0)
        else None
    )
    mismatches = engine_mismatches(cell, engine)
    if stats is not None and served_from_cache(stats.seconds_per_step):
        mismatches.insert(0, "served from the engine's cache, not rendered")
    row: dict[str, object] = {
        "plan_version": PLAN_VERSION,
        "session": session,
        "cell_id": cell.cell_id,
        "references": "+".join(cell.references),
        "mask": (cell.mask + ("+source" if cell.source else "")) if cell.mask else None,
        "cold": "yes" if cell.cold else "",
        "job_id": rendered.job.id,
        "finished_at": rendered.finished_at,
        "wall_seconds": round(rendered.wall_seconds, 1),
        "generation_seconds": stats.total_generation_time
        if stats is not None
        else None,
        "seconds_per_step": stats.seconds_per_step if stats is not None else None,
        "peak_memory_bytes": stats.peak_memory_bytes if stats is not None else None,
        "output_sha256": rendered.output_sha256,
        "clip": rendered.clip.relative_to(clips).as_posix(),
        "thumbnail": rendered.thumbnail.relative_to(clips).as_posix()
        if rendered.thumbnail is not None
        else None,
        "ran_sampler": engine.sampler if engine else None,
        "ran_scheduler": engine.scheduler if engine else None,
        "ran_steps": engine.steps if engine else None,
        "ran_seed": engine.seed if engine else None,
        "ran_adapter": engine.adapter if engine else None,
        "ran_adapter_strength": engine.adapter_strength if engine else None,
        "ran_video_shift": engine.video_shift if engine else None,
        "ran_audio_shift": engine.audio_shift if engine else None,
        "shift_ratio": round(ratio, 4) if ratio is not None else None,
        "ran_width": engine.width if engine else None,
        "ran_height": engine.height if engine else None,
        "ran_frames": engine.frame_count if engine else None,
        "ran_reference_fidelity": engine.reference_fidelity if engine else None,
        "ran_control_inputs": "+".join(engine.control_inputs) if engine else None,
        "ran_control_strength": engine.control_strength if engine else None,
        "ran_control_start": engine.control_start if engine else None,
        "ran_control_end": engine.control_end if engine else None,
        "engine_match": "yes" if not mismatches else "no: " + "; ".join(mismatches),
        "observation": "",
    }
    for field in dataclasses.fields(cell):
        if field.name in RESULT_COLUMNS and field.name not in row:
            row[field.name] = getattr(cell, field.name)
    return {column: _text(row.get(column)) for column in RESULT_COLUMNS}


def anchor_row(
    session: str, position: Literal["start", "end"], rendered: Rendered, clips: Path
) -> dict[str, str]:
    """One anchors row, so the recombination rule is checked, not remembered."""
    stats = rendered.job.stats
    row: dict[str, object] = {
        "plan_version": PLAN_VERSION,
        "session": session,
        "position": position,
        "job_id": rendered.job.id,
        "finished_at": rendered.finished_at,
        "wall_seconds": round(rendered.wall_seconds, 1),
        "generation_seconds": stats.total_generation_time
        if stats is not None
        else None,
        "seconds_per_step": stats.seconds_per_step if stats is not None else None,
        "peak_memory_bytes": stats.peak_memory_bytes if stats is not None else None,
        "output_sha256": rendered.output_sha256,
        "clip": rendered.clip.relative_to(clips).as_posix(),
        "thumbnail": rendered.thumbnail.relative_to(clips).as_posix()
        if rendered.thumbnail is not None
        else None,
    }
    return {column: _text(row.get(column)) for column in ANCHOR_COLUMNS}


def read_rows(path: Path) -> list[dict[str, str]]:
    """The rows of a results or anchors table; none when it does not exist yet."""
    if not path.exists():
        return []
    with path.open(newline="") as handle:
        return list(csv.DictReader(handle))


def append_row(path: Path, columns: Sequence[str], row: dict[str, str]) -> None:
    """Append one row, writing the header first on a new table.

    Each row is flushed as it is written, so a session interrupted after a
    render has already recorded it and a resumed run does not repeat it.
    """
    new = not path.exists()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(columns))
        if new:
            writer.writeheader()
        writer.writerow(row)


def anchors_verdict(rows: Iterable[dict[str, str]]) -> list[str]:
    """Whether each session's anchors agree, within it and with the first session's.

    Byte-identical output is the strong signal the plan asks for; a session
    whose anchors differ is not comparable until the difference is explained.
    """
    sessions: dict[str, dict[str, str]] = {}
    cached: set[str] = set()
    for row in rows:
        sessions.setdefault(row["session"], {})[row["position"]] = row["output_sha256"]
        per_step = row.get("seconds_per_step") or ""
        if per_step and served_from_cache(float(per_step)):
            cached.add(row["session"])
    lines: list[str] = []
    reference: str | None = None
    for session, anchors in sessions.items():
        start, end = anchors.get("start"), anchors.get("end")
        if session in cached:
            # Byte-identical output from the cache proves nothing about drift.
            lines.append(
                f"{session}: an anchor was served from the engine's cache; "
                "not a measurement"
            )
            continue
        if start is None or end is None:
            lines.append(
                f"{session}: open "
                f"(anchors so far: {', '.join(sorted(anchors)) or 'none'})"
            )
            continue
        if start != end:
            lines.append(
                f"{session}: anchors DIFFER within the session; "
                "not comparable until explained"
            )
            continue
        if reference is None:
            reference = start
            lines.append(f"{session}: anchors agree; the reference session")
        elif start == reference:
            lines.append(
                f"{session}: anchors agree, byte-identical with the reference session"
            )
        else:
            lines.append(
                f"{session}: anchors agree within the session "
                "but DIFFER from the reference session"
            )
    return lines


SIGMA_COLUMNS: Final = (
    "scheduler",
    "steps",
    "video_shift",
    "audio_shift",
    "count",
    "expected",
    "sigmas",
)

Schedule = tuple[str, int, float, float | None]
"""What decides a render's sigmas: scheduler, steps, and the two shifts that ran."""
SigmaCalculator = Callable[[str, int, float, float | None], list[float]]


def schedules(rows: Iterable[dict[str, str]]) -> list[Schedule]:
    """The distinct schedules the recorded renders ran, from their ``ran_*`` columns.

    The shifts are the ones the host recorded, so a cell that left them to
    its adapter is computed at the adapter's values, not the anchor's.
    """
    seen: dict[Schedule, None] = {}
    for row in rows:
        scheduler, steps, video = (
            row.get("ran_scheduler"),
            row.get("ran_steps"),
            row.get("ran_video_shift"),
        )
        if not scheduler or not steps or not video:
            continue
        audio = row.get("ran_audio_shift") or None
        seen[(scheduler, int(steps), float(video), float(audio) if audio else None)] = (
            None
        )
    return list(seen)


def comfy_sigmas(comfy_root: Path) -> SigmaCalculator:
    """The pinned ComfyUI's own sigma calculation, without loading the model.

    ``BasicScheduler`` asks ``calculate_sigmas`` for the schedule of the
    model's sampling object and keeps the last ``steps + 1`` values. H3's
    sampling object is the flow sampler ``MiniMaxH3SigmaShift`` builds from
    the two shifts; its schedule depends on nothing else, because the
    timestep multiplier cancels in ``sigma``. So the schedule a render ran is
    reproduced exactly from its recorded scheduler, steps, and shifts. Run
    this with the Python of the ComfyUI runtime the fleet provisioned.
    """
    sys.path.insert(0, str(comfy_root))
    sampling_module = importlib.import_module("comfy.model_sampling")
    samplers = importlib.import_module("comfy.samplers")
    sampling_type = type(
        "MiniMaxH3Sampling",
        (sampling_module.ModelSamplingAV, sampling_module.CONST),
        {},
    )

    def calculate(
        scheduler: str, steps: int, video_shift: float, audio_shift: float | None
    ) -> list[float]:
        sampling = sampling_type(None)
        sampling.set_parameters(shift=video_shift, audio_shift=audio_shift)
        sigmas = samplers.calculate_sigmas(sampling, scheduler, steps).cpu()
        return [float(value) for value in sigmas[-(steps + 1) :]]

    return calculate


def fill_sigmas(
    results: Path, table: Path, calculate: SigmaCalculator
) -> list[dict[str, str]]:
    """Append the sigmas of every schedule the results ran and the table lacks.

    ``count`` below ``expected`` is the failure Block 2 watches for: a
    scheduler that de-duplicates timesteps hands the sampler fewer stops than
    the adapter was distilled for.
    """
    known = {
        (
            row["scheduler"],
            int(row["steps"]),
            float(row["video_shift"]),
            float(row["audio_shift"]) if row["audio_shift"] else None,
        )
        for row in read_rows(table)
    }
    added: list[dict[str, str]] = []
    for schedule in schedules(read_rows(results)):
        if schedule in known:
            continue
        scheduler, steps, video, audio = schedule
        sigmas = calculate(scheduler, steps, video, audio)
        row = {
            "scheduler": scheduler,
            "steps": str(steps),
            "video_shift": _text(video),
            "audio_shift": _text(audio),
            "count": str(len(sigmas)),
            "expected": str(steps + 1),
            "sigmas": " ".join(f"{value:.6f}" for value in sigmas),
        }
        append_row(table, SIGMA_COLUMNS, row)
        added.append(row)
    return added


SSIM_COLUMNS: Final = (
    "session",
    "cell_id",
    "frames",
    "unmasked_fraction",
    "ssim_outside_mask",
)

Frames = list["NDArray[numpy.float64]"]
"""Grey frames scaled to 0..1, one array of height by width per frame."""
FrameReader = Callable[[Path], Frames]
SSIM_WINDOW: Final = 7


def fit_frames(frames: Frames, count: int, width: int, height: int) -> Frames:
    """Fit frames to a render as the ControlNet node fits its inputs.

    ``MiniMaxH3FunControlPatch`` indexes ``count`` frames, holding the last
    when the input is short, then scales each to the canvas with a centre
    crop. The source and mask are fitted the same way before comparison, so
    the pixels compared are the pixels the render was asked to keep.
    """
    import numpy as np

    fitted: Frames = []
    for index in range(count):
        frame = frames[min(index, len(frames) - 1)]
        rows, columns = frame.shape
        # Crop the centre to the canvas's shape, then resize bilinearly.
        if columns * height > rows * width:
            kept = round(rows * width / height)
            left = (columns - kept) // 2
            frame = frame[:, left : left + kept]
        else:
            kept = round(columns * height / width)
            top = (rows - kept) // 2
            frame = frame[top : top + kept, :]
        rows, columns = frame.shape
        y = np.clip((np.arange(height) + 0.5) * rows / height - 0.5, 0, rows - 1)
        x = np.clip((np.arange(width) + 0.5) * columns / width - 0.5, 0, columns - 1)
        y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
        y1, x1 = np.minimum(y0 + 1, rows - 1), np.minimum(x0 + 1, columns - 1)
        wy, wx = (y - y0)[:, None], (x - x0)[None, :]
        top_row = frame[y0][:, x0] * (1 - wx) + frame[y0][:, x1] * wx
        bottom_row = frame[y1][:, x0] * (1 - wx) + frame[y1][:, x1] * wx
        fitted.append(top_row * (1 - wy) + bottom_row * wy)
    return fitted


def _uniform(image: NDArray[numpy.float64]) -> NDArray[numpy.float64]:
    """The mean over a ``SSIM_WINDOW`` square around each pixel, edges reflected."""
    import numpy as np

    radius = SSIM_WINDOW // 2
    padded = np.pad(image, radius, mode="reflect")
    summed = padded.cumsum(axis=0).cumsum(axis=1)
    summed = np.pad(summed, ((1, 0), (1, 0)))
    size = SSIM_WINDOW
    total = (
        summed[size:, size:]
        - summed[:-size, size:]
        - summed[size:, :-size]
        + summed[:-size, :-size]
    )
    return total / (size * size)


def ssim_map(
    first: NDArray[numpy.float64], second: NDArray[numpy.float64]
) -> NDArray[numpy.float64]:
    """Structural similarity per pixel, as scikit-image computes it by default.

    A 7 by 7 uniform window, sample covariance, and the usual stabilisers for
    a 0..1 range.
    """
    ux, uy = _uniform(first), _uniform(second)
    uxx, uyy, uxy = (
        _uniform(first * first),
        _uniform(second * second),
        _uniform(first * second),
    )
    samples = SSIM_WINDOW * SSIM_WINDOW
    norm = samples / (samples - 1)
    vx, vy, vxy = norm * (uxx - ux * ux), norm * (uyy - uy * uy), norm * (uxy - ux * uy)
    c1, c2 = 0.01**2, 0.03**2
    return ((2 * ux * uy + c1) * (2 * vxy + c2)) / (
        (ux * ux + uy * uy + c1) * (vx + vy + c2)
    )


def masked_ssim(result: Frames, source: Frames, mask: Frames) -> tuple[float, float]:
    """SSIM between a render and its source where the mask kept the source.

    Returns the mean structural similarity over the unmasked pixels of every
    frame, and the fraction of pixels that were unmasked. The mask is fitted
    to the render and thresholded at one half, as the node thresholds it.
    """
    height, width = result[0].shape
    fitted_source = fit_frames(source, len(result), width, height)
    fitted_mask = fit_frames(mask, len(result), width, height)
    total, kept = 0.0, 0
    pixels = 0
    for frame, original, regenerate in zip(
        result, fitted_source, fitted_mask, strict=True
    ):
        keep = regenerate <= 0.5
        total += float(ssim_map(frame, original)[keep].sum())
        kept += int(keep.sum())
        pixels += keep.size
    return (total / kept if kept else float("nan")), kept / pixels


def pyav_frames(path: Path) -> Frames:
    """Grey frames of a clip or a still, read with the ComfyUI runtime's PyAV."""
    av = importlib.import_module("av")
    frames: Frames = []
    with av.open(str(path)) as container:
        for frame in container.decode(video=0):
            frames.append(frame.to_ndarray(format="gray").astype("float64") / 255.0)
    return frames


def fill_ssim(
    results: Path,
    table: Path,
    clips: Path,
    session: str,
    media: dict[MediaName, Path],
    read: FrameReader,
) -> list[dict[str, str]]:
    """Measure one session's Block 6 renders that kept a source clip.

    The media given are the ones that session rendered from; each session
    may supply its own, so a measurement is bound to the session it names
    and another session's rows are left for their own run.
    """
    known = {(row["session"], row["cell_id"]) for row in read_rows(table)}
    added: list[dict[str, str]] = []
    source_path = media.get("source")
    for row in read_rows(results):
        if row["session"] != session:
            continue
        if row["block"] != "6" or not row["mask"].endswith("+source"):
            continue
        if (row["session"], row["cell_id"]) in known:
            continue
        mask_name = cast("MediaName", row["mask"].removesuffix("+source"))
        mask_path = media.get(mask_name)
        if source_path is None or mask_path is None:
            raise ValueError(f"{row['cell_id']} needs --source and --{mask_name}")
        result = read(clips / row["clip"])
        score, unmasked = masked_ssim(result, read(source_path), read(mask_path))
        entry = {
            "session": row["session"],
            "cell_id": row["cell_id"],
            "frames": str(len(result)),
            "unmasked_fraction": f"{unmasked:.4f}",
            "ssim_outside_mask": f"{score:.4f}",
        }
        append_row(table, SSIM_COLUMNS, entry)
        added.append(entry)
    return added


Clock = Callable[[], float]
Sleep = Callable[[float], Awaitable[None]]


class Runner:
    """Renders cells on one Skulk API and records them.

    The API client is the Studio's own, so the harness reads jobs and the
    fleet exactly as the Studio does. Re-placing a card for a cold cell is a
    fleet mutation the Studio never makes, so it goes through a separate
    client here rather than widening the capability's own.
    """

    def __init__(
        self,
        api: SkulkApi,
        control: httpx.AsyncClient,
        clips: Path,
        media: dict[MediaName, Path],
        *,
        clock: Clock = time.monotonic,
        sleep: Sleep = asyncio.sleep,
        say: Callable[[str], None] = print,
        allow_swap: bool = False,
    ) -> None:
        self.allow_swap = allow_swap
        self.api = api
        self.control = control
        self.clips = clips
        self.media = media
        self.clock = clock
        self.sleep = sleep
        self.say = say

    async def render(self, session: str, cell: Cell) -> Rendered:
        """Submit one cell, wait for it, and keep its clip and thumbnail."""
        if cell.cold:
            await self.replace_card(cell.model)
        else:
            await self.ensure_placed(cell.model)
        files: list[tuple[str, tuple[str, bytes]]] = []
        for field, name in cell.parts():
            path = self.media.get(name)
            if path is None:
                raise ValueError(
                    f"{cell.cell_id} needs the {name} media; pass --{name}"
                )
            files.append((field, (path.name, path.read_bytes())))
        started = self.clock()
        job = await self.api.create_video(cell.body(prompt_text(cell.prompt)), files)
        self.say(f"{cell.cell_id}: job {job.id} submitted")
        deadline = started + RENDER_TIMEOUT_SECONDS
        while job.status not in ("completed", "failed", "cancelled"):
            if self.clock() > deadline:
                await self.api.cancel_video(job.id)
                raise TimeoutError(
                    f"{cell.cell_id} did not finish in {RENDER_TIMEOUT_SECONDS} s"
                )
            await self.sleep(POLL_SECONDS)
            job = await self.api.video(job.id)
        if job.status != "completed":
            raise RuntimeError(f"{cell.cell_id} {job.status}: {job.error}")
        wall = self.clock() - started
        target = self.clips / session / f"{cell.cell_id}.mp4"
        target.parent.mkdir(parents=True, exist_ok=True)
        # The host names the clip's digest; the download is verified against
        # it before it is kept, so a recorded digest is always the clip's.
        expected = job.output.sha256 if job.output is not None else None
        digest, _ = await self.api.download(job.id, "video", target, expected)
        thumbnail: Path | None = None
        if job.output is not None and job.output.has_thumbnail:
            thumbnail = target.with_suffix(".jpg")
            await self.api.download(job.id, "thumbnail", thumbnail)
        self.say(f"{cell.cell_id}: completed in {wall:.0f} s, {digest[:12]}")
        return Rendered(
            job=job,
            wall_seconds=wall,
            finished_at=int(time.time()),
            output_sha256=digest,
            clip=target,
            thumbnail=thumbnail,
        )

    async def ensure_placed(self, model: str) -> None:
        """The cell's card ready on the fleet, swapping the other card out if allowed.

        One GB10 holds one H3 card comfortably, so a session that moves
        between the keyframe card (the anchors) and the reference card (Block
        7) swaps them. That is a fleet mutation, so it happens only when the
        operator asked for it; otherwise a missing card stops the session
        with the reason.
        """
        _, placed = await self.api.fleet()
        if any(instance.model_id == model and instance.ready for instance in placed):
            return
        if not self.allow_swap:
            raise RuntimeError(
                f"{model} is not placed and ready; place it, "
                "or pass --swap to let the harness swap cards"
            )
        others = [
            instance.instance_id
            for instance in placed
            if instance.model_id in (FL2VA_CARD, REF2VA_CARD)
            and instance.model_id != model
            and instance.instance_id is not None
        ]
        self.say(f"{model}: swapping it in for {len(others)} other H3 placement(s)")
        await self._place(model, others)

    async def replace_card(self, model: str) -> None:
        """Tear the card's placement down and place it again, cold.

        Waits for the old instance to leave the fleet and the new one to be
        ready, so the next render pays exactly one cold start. When swapping is
        allowed the other H3 card goes too: a cold anchor after Block 7 would
        otherwise place the keyframe card beside the reference card on a GPU
        that holds one of them.
        """
        _, placed = await self.api.fleet()
        swapped = (FL2VA_CARD, REF2VA_CARD) if self.allow_swap else ()
        old = [
            instance.instance_id
            for instance in placed
            if instance.instance_id is not None
            and (instance.model_id == model or instance.model_id in swapped)
        ]
        await self._place(model, old)

    async def _place(self, model: str, old: Sequence[str]) -> None:
        """Delete ``old``, wait for it to go, place ``model``, and wait for ready."""
        for instance_id in old:
            response = await self.control.delete(f"/instance/{instance_id}")
            response.raise_for_status()
        deadline = self.clock() + PLACE_TIMEOUT_SECONDS
        while True:
            _, placed = await self.api.fleet()
            if not any(instance.instance_id in old for instance in placed):
                break
            if self.clock() > deadline:
                raise TimeoutError(f"{model} was not torn down")
            await self.sleep(POLL_SECONDS)
        response = await self.control.post("/place_instance", json={"model_id": model})
        response.raise_for_status()
        while True:
            _, placed = await self.api.fleet()
            if any(
                instance.model_id == model and instance.ready for instance in placed
            ):
                self.say(f"{model}: placed again and ready")
                return
            if self.clock() > deadline:
                raise TimeoutError(f"{model} did not come back ready")
            await self.sleep(POLL_SECONDS)

    async def session(
        self,
        session: str,
        cells: Sequence[Cell],
        results: Path = RESULTS,
        anchors: Path = ANCHORS,
    ) -> None:
        """Run ``A0 · cells · A0``, skipping whatever the session already recorded."""
        opened = {
            row["position"] for row in read_rows(anchors) if row["session"] == session
        }
        if "end" in opened:
            raise ValueError(f"session {session} is closed; start a new session")
        if "start" not in opened:
            append_row(
                anchors,
                ANCHOR_COLUMNS,
                anchor_row(
                    session,
                    "start",
                    # Cold, so the anchor is always rendered: in a process that
                    # already rendered A0, ComfyUI would answer from its cache.
                    await self.render(
                        session, replace(A0, cell_id="a0-start", cold=True)
                    ),
                    self.clips,
                ),
            )
        done = {
            row["cell_id"] for row in read_rows(results) if row["session"] == session
        }
        for cell in cells:
            if cell.cell_id in done:
                self.say(f"{cell.cell_id}: recorded already, skipped")
                continue
            append_row(
                results,
                RESULT_COLUMNS,
                result_row(session, cell, await self.render(session, cell), self.clips),
            )
        append_row(
            anchors,
            ANCHOR_COLUMNS,
            anchor_row(
                session,
                "end",
                await self.render(session, replace(A0, cell_id="a0-end", cold=True)),
                self.clips,
            ),
        )
        for line in anchors_verdict(read_rows(anchors)):
            self.say(line)


MEDIA_FLAGS: Final[dict[MediaName, str]] = {
    "face": "Block 7's face image",
    "clip": "Block 7's reference clip",
    "canny": "Block 5's edge clip, derived from the source clip",
    "depth": "Block 5's depth clip (Depth Anything 3)",
    "pose": "Block 5's pose clip (SDPose)",
    "shapes": "Block 5's synthetic moving-shape clip",
    "mask-small": "Block 6's small static mask",
    "mask-large": "Block 6's large static mask",
    "mask-moving": "Block 6's mask that moves across the clip",
    "source": "Block 6's source clip, an earlier A0 render",
}


def plan_line(cell: Cell) -> str:
    """One cell as the plan command prints it."""
    shifts = (
        f"{_text(cell.video_shift) or 'adapter'}/{_text(cell.audio_shift) or 'adapter'}"
    )
    parts = [
        f"{cell.cell_id}:",
        cell.prompt,
        cell.size,
        f"{cell.steps} steps",
        f"{cell.sampler}/{cell.scheduler}",
        f"adapter={cell.adapter or 'none'}",
        f"shifts={shifts}",
    ]
    if cell.reference_fidelity is not None:
        parts.append(f"fidelity={cell.reference_fidelity}")
    if cell.references:
        parts.append("refs=" + "+".join(cell.references))
    if cell.control is not None:
        parts.append(f"control={cell.control}")
    if cell.mask is not None:
        parts.append(f"mask={cell.mask}{'+source' if cell.source else ''}")
    if cell.control_strength is not None:
        window = f"{_text(cell.control_start) or '0'}-{_text(cell.control_end) or '1'}"
        parts.append(f"strength={_text(cell.control_strength)} window={window}")
    if cell.cold:
        parts.append("COLD")
    return " ".join(parts)


def plan_lines(cells: Sequence[Cell]) -> list[str]:
    """A plan's cells, one line each, and what they cost by the Studio's estimator."""
    total = sum(cell.estimated_seconds() for cell in cells)
    return [
        *(plan_line(cell) for cell in cells),
        f"{len(cells)} cells, about {total / 3600:.1f} h by the Studio's estimator, "
        "plus two anchors",
    ]


def _cells(blocks: Sequence[str], scheduler: str) -> list[Cell]:
    cells: list[Cell] = []
    for name in blocks:
        if name not in BLOCKS:
            raise SystemExit(f"no block {name}; the harness runs {', '.join(BLOCKS)}")
        cells.extend(block3(scheduler) if name == "3" else BLOCKS[name]())
    return cells


async def _run(args: argparse.Namespace, cells: Sequence[Cell]) -> None:
    import httpx

    from foxlight_video_studio.skulk_api import SkulkApi

    media: dict[MediaName, Path] = {}
    for name in MEDIA_FLAGS:
        value = cast("str | None", getattr(args, name.replace("-", "_")))
        if value is not None:
            media[name] = Path(value)
    api = SkulkApi(args.api)
    async with httpx.AsyncClient(base_url=args.api, timeout=120.0) as control:
        try:
            await Runner(
                api,
                control,
                Path(args.clips).expanduser(),
                media,
                allow_swap=args.swap,
            ).session(args.session, cells)
        finally:
            await api.close()


def build_parser() -> argparse.ArgumentParser:
    """The command line: plan, run, confirm, anchors, ssim, sigmas."""
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(dest="command", required=True)
    ltx_plan = commands.add_parser(
        "ltx-plan", help="show the five-case LTX distilled baseline"
    )
    ltx_plan.add_argument("--model", required=True, help="the exact selected LTX card")
    ltx_run = commands.add_parser("ltx-run", help="collect LTX API/integrity evidence")
    for flag, description in (
        ("api", "Skulk API with the selected card already mounted"),
        ("model", "the exact selected LTX distilled card"),
        ("session", "a new evidence session name"),
        ("clips", "evidence directory outside the checkout"),
        ("first-frame", "first PNG, JPEG or WebP reference image"),
        ("last-frame", "last/middle PNG, JPEG or WebP reference image"),
    ):
        ltx_run.add_argument(f"--{flag}", required=True, help=description)
    ltx_run.add_argument(
        "--timeout", type=float, default=7200.0, help="deadline in seconds per case"
    )
    plan = commands.add_parser("plan", help="list a block's cells and their estimate")
    plan.add_argument("--block", action="append", required=True)
    plan.add_argument(
        "--scheduler", default="simple", help="Block 3's scheduler: Block 1's winner"
    )
    for command_name, command_help in (
        ("run", "run blocks as one session"),
        ("confirm", "run cells at the trained canvas"),
    ):
        command = commands.add_parser(command_name, help=command_help)
        command.add_argument(
            "--api", required=True, help="the Skulk API, e.g. http://host:52415"
        )
        command.add_argument(
            "--session", required=True, help="a new id per sitting, e.g. 2026-09-24a"
        )
        command.add_argument(
            "--clips",
            required=True,
            help="where the clips are kept, outside the repository",
        )
        command.add_argument(
            "--scheduler",
            default="simple",
            help="Block 3's scheduler: Block 1's winner",
        )
        # A name of its own: reusing the command's would leave the last media
        # flag in it, and the run command would take --cell instead of --block.
        for flag, flag_help in MEDIA_FLAGS.items():
            command.add_argument(f"--{flag}", help=flag_help)
        command.add_argument(
            "--swap",
            action="store_true",
            help="let the harness swap H3 cards when a cell needs the other one",
        )
        if command_name == "run":
            command.add_argument("--block", action="append", required=True)
        else:
            command.add_argument(
                "--cell",
                action="append",
                required=True,
                help="a draft cell id to confirm",
            )
    commands.add_parser("anchors", help="whether the recorded sessions agree")
    ssim = commands.add_parser(
        "ssim", help="Block 6: is the unmasked region unchanged? (ComfyUI's Python)"
    )
    ssim.add_argument("--clips", required=True, help="where the session clips are kept")
    ssim.add_argument(
        "--session", required=True, help="the session whose renders the media produced"
    )
    for flag, flag_help in MEDIA_FLAGS.items():
        if flag == "source" or flag.startswith("mask-"):
            ssim.add_argument(f"--{flag}", help=flag_help)
    sigmas = commands.add_parser(
        "sigmas", help="the sigmas every recorded schedule ran (ComfyUI's Python)"
    )
    sigmas.add_argument(
        "--comfy", required=True, help="the pinned ComfyUI checkout the fleet runs"
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """Run one command of the harness; returns the exit status."""
    args = build_parser().parse_args(argv)
    if args.command in {"ltx-plan", "ltx-run"}:
        # Direct script execution and imported/module execution have different
        # module roots. Keep both operator entry points working without a new
        # runtime dependency or changing the historical H3 commands.
        if __package__:
            from . import qualify_ltx
        else:
            import qualify_ltx

        return qualify_ltx.main(args)
    if args.command == "plan":
        for line in plan_lines(_cells(args.block, args.scheduler)):
            print(line)
    elif args.command == "run":
        asyncio.run(_run(args, _cells(args.block, args.scheduler)))
    elif args.command == "confirm":
        asyncio.run(
            _run(
                args,
                [
                    full_canvas(find_cell(cell_id, args.scheduler))
                    for cell_id in args.cell
                ],
            )
        )
    elif args.command == "ssim":
        given: dict[MediaName, Path] = {}
        for name in MEDIA_FLAGS:
            value = cast("str | None", getattr(args, name.replace("-", "_"), None))
            if value is not None:
                given[name] = Path(value)
        for row in fill_ssim(
            RESULTS,
            SSIM,
            Path(args.clips).expanduser(),
            cast("str", args.session),
            given,
            pyav_frames,
        ):
            print(
                f"{row['cell_id']}: SSIM {row['ssim_outside_mask']} outside the mask "
                f"({row['unmasked_fraction']} of the frame)"
            )
    elif args.command == "sigmas":
        for row in fill_sigmas(RESULTS, SIGMAS, comfy_sigmas(Path(args.comfy))):
            short = "" if row["count"] == row["expected"] else "  FEWER THAN ASKED"
            print(
                f"{row['scheduler']} {row['steps']} steps "
                f"shift {row['video_shift']}/{row['audio_shift']}: "
                f"{row['count']} sigmas{short}"
            )
    else:
        for line in anchors_verdict(read_rows(ANCHORS)):
            print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
