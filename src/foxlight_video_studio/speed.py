"""How long a render will take, learned from the host's own finished renders.

The studio does not carry figures measured on some other machine: a host it
has never rendered on gets no estimate, and every finished render teaches the
host's speed on that card. What is built in is only what holds on any
hardware: how many model evaluations each sampler makes per step, and how the
cost of one evaluation grows with the canvas beyond the canvases a host has
rendered.

A render's wall clock is three terms. The engine stages the model's weights
once, inside its sampling clock (``start``); it evaluates the model some
number of times, each at a cost that depends on the canvas (``passes``); and
it encodes the prompt, decodes, and muxes outside that clock (``tail``).

The SDK's operations can carry an estimate, but it does not calculate video
cost. Studio learns this model from finished backend jobs and supplies it to
planning/readiness. Host/card attribution, sampler evaluation counts and
canvas scaling are application assumptions, not general SDK guarantees.

No observation means no estimate. Attribution must be unambiguous, and a
failure to remember timing cannot take away a successfully collected clip.
The estimate is descriptive and excluded from the reviewed render digest;
a better estimate after another take does not change what was approved.
These separation patterns are reusable; the H3 cost equations are not.
"""

import hashlib
import json
import math
import re
import statistics
import threading
from collections.abc import Sequence
from pathlib import Path
from typing import Final, cast, final

from pydantic import JsonValue, ValidationError

from .contracts import (
    MAX_SPEED_POINTS,
    MAX_TIMINGS,
    HostSpeed,
    SpeedPoint,
    Timing,
)

SAMPLER_PASSES: Final[dict[str, tuple[int, int]]] = {
    **dict.fromkeys(
        (
            "res_multistep",
            "res_multistep_ancestral",
            "euler",
            "euler_ancestral",
            "lms",
            "dpmpp_2m",
            "dpmpp_2m_sde",
            "dpmpp_2m_sde_gpu",
            "dpmpp_2m_sde_heun",
            "dpmpp_2m_sde_heun_gpu",
            "dpmpp_3m_sde",
            "dpmpp_3m_sde_gpu",
            "ddpm",
            "lcm",
            "ipndm",
            "ipndm_v",
            "deis",
            "gradient_estimation",
            "er_sde",
            "sa_solver",
            "ddim",
            "uni_pc",
            "uni_pc_bh2",
        ),
        (1, 0),
    ),
    **dict.fromkeys(
        (
            "heun",
            "exp_heun_2_x0",
            "exp_heun_2_x0_sde",
            "dpm_2",
            "dpm_2_ancestral",
            "dpmpp_2s_ancestral",
            "dpmpp_sde",
            "dpmpp_sde_gpu",
            "seeds_2",
            "sa_solver_pece",
        ),
        (2, 1),
    ),
    "seeds_3": (3, 2),
    "heunpp2": (3, 3),
}
"""Model evaluations per step for each sampler, and how many its last steps save.

Read from ComfyUI's ``k_diffusion/sampling.py`` at the engine's pinned
commit. A second-order sampler evaluates twice per step and once on its final
step, whose next sigma is zero (``2N - 1``); ``seeds_3`` saves two on that
step (``3N - 2``); ``heunpp2`` takes one on its final step and two on the one
before (``3N - 3``); ``sa_solver_pece`` skips its corrector on the first step
instead of the last, which is the same total. The core renders through
``SamplerCustomAdvanced`` with ``BasicScheduler`` sigmas, so no sampler loses
a step to KSampler's discarded penultimate sigma. These counts hold on any
hardware; seconds per evaluation are what each host learns.
"""

GROW_EXPONENT: Final = 1.5
"""How one evaluation's cost grows with canvas volume past the largest canvas
a host has rendered.

A transformer pass costs a linear term per token (projections and the MLP)
plus attention, which grows with the square of the token count. At MiniMax
H3's trained canvas (1344x768, 121 frames: about 31k tokens after its 16x
spatial and 4x temporal VAE and 2x2 patches) attention is about 0.84 of the
linear work for its 50 layers of width 5376 and MLP 14336, which makes the
local exponent 1 + 0.84 / 1.84, about 1.46. Between canvases a host has
rendered, its own measured slope applies instead."""

SHRINK_EXPONENT: Final = 1.0
"""How the cost falls below the smallest canvas a host has rendered.

Attention shrinks faster than the canvas, but a small canvas leaves an
accelerator partly idle while its fixed per-pass work stays, so cost falls
more slowly than attention alone predicts. Linear is the bound that does not
promise a small render finishes sooner than it can."""

INTERCEPT_MIN_RENDERS: Final = 2
"""Renders at one canvas, with different evaluation counts, that separate the
once-per-render start from the per-evaluation cost."""


def model_passes(sampler: str, steps: int) -> int | None:
    """Model evaluations ``sampler`` makes over ``steps``; None if it is unknown."""
    cost = SAMPLER_PASSES.get(sampler)
    if cost is None:
        return None
    per_step, saved = cost
    return max(steps, per_step * steps - saved)


def canvas_volume(width: int, height: int, frames: int) -> int:
    """The canvas's size in pixels across every frame, the unit speed is learned in."""
    return width * height * frames


def _start_seconds(timings: Sequence[Timing]) -> float:
    """The once-per-render staging inside the sampling clock, when it can be told apart.

    At one canvas the sampling clock is ``start + passes * per_pass``; renders
    there with different evaluation counts fit both terms. The median across
    canvases is the host's; with no such pair the start stays folded into the
    per-evaluation cost, which errs long on a render with more steps.
    """
    by_volume: dict[int, list[Timing]] = {}
    for timing in timings:
        by_volume.setdefault(
            canvas_volume(timing.width, timing.height, timing.frames), []
        ).append(timing)
    starts: list[float] = []
    for group in by_volume.values():
        if len(group) < INTERCEPT_MIN_RENDERS or len({t.passes for t in group}) < 2:
            continue
        passes = [float(t.passes) for t in group]
        seconds = [t.sampling_seconds for t in group]
        slope, intercept = statistics.linear_regression(passes, seconds)
        if slope <= 0:
            # Noise that makes more evaluations cheaper says nothing about the start.
            continue
        starts.append(min(max(0.0, intercept), min(seconds)))
    return statistics.median(starts) if starts else 0.0


def learn(timings: Sequence[Timing], host_key: str, model: str) -> HostSpeed | None:
    """The speed ``host_key`` has shown on ``model``; None before its first render."""
    mine = [
        t
        for t in timings
        if t.host_key == host_key and t.model == model and t.execution_key is None
    ]
    if not mine:
        return None
    start = _start_seconds(mine)
    per_pass: dict[int, list[float]] = {}
    for timing in mine:
        cost = max(0.0, timing.sampling_seconds - start) / timing.passes
        if cost > 0:
            per_pass.setdefault(
                canvas_volume(timing.width, timing.height, timing.frames), []
            ).append(cost)
    if not per_pass:
        return None
    # The canvases rendered most often carry the figure; ties go to the larger.
    kept = sorted(
        per_pass.items(), key=lambda item: (len(item[1]), item[0]), reverse=True
    )[:MAX_SPEED_POINTS]
    points = tuple(
        SpeedPoint(
            volume=volume,
            seconds_per_pass=statistics.median(costs),
            renders=len(costs),
        )
        for volume, costs in sorted(kept)
    )
    return HostSpeed(
        host=mine[-1].host,
        renders=len(mine),
        points=points,
        start_seconds=start,
        tail_seconds=statistics.median(
            max(0.0, t.total_seconds - t.sampling_seconds) for t in mine
        ),
        grow_exponent=GROW_EXPONENT,
        shrink_exponent=SHRINK_EXPONENT,
    )


_CAMEL: Final = re.compile(r"(?<=[a-z0-9])([A-Z])")


def _snake_keys(value: JsonValue) -> JsonValue:
    """The same JSON with every object key in snake_case."""
    if isinstance(value, dict):
        return {
            _CAMEL.sub(r"_\1", key).lower(): _snake_keys(item)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_snake_keys(item) for item in value]
    return value


def _anchor_order(anchor: dict[str, JsonValue]) -> tuple[str, float]:
    """A role-then-time order for reference anchors."""
    role = anchor.get("role")
    at = anchor.get("at_seconds")
    return (
        role if isinstance(role, str) else "",
        float(at) if isinstance(at, int | float) else -1.0,
    )


def exact_timing_key(identity: str, parameters: dict[str, JsonValue]) -> str:
    """Bind LTX timing to an exact card/build/host and resolved workflow geometry.

    Seed and prompt wording do not change the workflow. Reference roles/times
    and relay segment lengths do; their media bytes are never retained here.
    """
    fields = (
        "model",
        "mode",
        "seconds",
        "size",
        "steps",
        "audio",
        "pipeline",
        "decoder",
        "guidance",
        "temporal_upscalings",
        "generated_keyframe_interval",
        "duration",
        "duration_min_seconds",
        "audio_conditioning",
        "editing",
        "inpainting",
    )
    # Core's /state writes nested objects in camelCase (atSeconds,
    # startSeconds) while a plan carries snake_case, so both sides are read
    # through one spelling before they are compared.
    normalized = _snake_keys(parameters)
    parameters = normalized if isinstance(normalized, dict) else {}
    values: dict[str, JsonValue] = {name: parameters.get(name) for name in fields}
    # Core serializes its inactive integer default; older hosts and Studio's
    # baseline request omit it. Both represent the same single-density work.
    values["temporal_upscalings"] = parameters.get("temporal_upscalings") or 0
    references = parameters.get("references")
    # Core numbers attachments in its own role order and the page keeps the
    # order they were attached in; the work is the same, so the anchors are
    # compared in one canonical order.
    anchors: list[dict[str, JsonValue]] = [
        {"role": item.get("role"), "at_seconds": item.get("at_seconds")}
        for item in (references if isinstance(references, list) else [])
        if isinstance(item, dict)
    ]
    ordered: list[JsonValue] = [*sorted(anchors, key=_anchor_order)]
    values["anchors"] = ordered
    relay = parameters.get("prompt_relay")
    segments = relay.get("segments") if isinstance(relay, dict) else None
    values["scenes"] = (
        [item.get("length") for item in segments if isinstance(item, dict)]
        if isinstance(segments, list)
        else []
    )
    # A Union guide that is derived on the host runs preprocessors a ready
    # guide skips, and each guide derives differently. Only a Union render
    # carries the field, so every other key stays what it was.
    union = parameters.get("union_control")
    if isinstance(union, dict):
        guide = union.get("guide")
        values["union"] = {
            "guide": guide if isinstance(guide, str) else "edges",
            "preprocessed": union.get("preprocessed") is True,
        }
    values["identity"] = identity
    return hashlib.sha256(
        json.dumps(values, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def estimate_exact(timings: Sequence[Timing], key: str | None) -> int | None:
    """Median complete LTX render time for this exact context, without extrapolation.

    A render whose sampler reported no steps was a cached graph result
    (ComfyUI reuses an identical prompt's outputs), not a measure of the
    work; an earlier release recorded such reruns, so they are passed over.
    """
    matches = [
        timing.total_seconds
        for timing in timings
        if key is not None
        and timing.execution_key == key
        and timing.sampling_seconds > 0
    ]
    return math.ceil(statistics.median(matches)) if matches else None


def seconds_per_pass(speed: HostSpeed, volume: int) -> float:
    """One evaluation's cost at ``volume``: interpolated if learned, else scaled."""
    points = speed.points
    first, last = points[0], points[-1]
    if volume <= first.volume:
        return first.seconds_per_pass * (volume / first.volume) ** speed.shrink_exponent
    if volume >= last.volume:
        return last.seconds_per_pass * (volume / last.volume) ** speed.grow_exponent
    for low, high in zip(points, points[1:], strict=False):
        if low.volume <= volume <= high.volume:
            # Straight in log-log space: the cost follows a power of the
            # volume between two canvases the host has rendered.
            share = math.log(volume / low.volume) / math.log(high.volume / low.volume)
            return math.exp(
                math.log(low.seconds_per_pass)
                + share * math.log(high.seconds_per_pass / low.seconds_per_pass)
            )
    return last.seconds_per_pass


def estimate_seconds(
    speed: HostSpeed | None, passes: int | None, volume: int
) -> int | None:
    """Wall clock for ``passes`` evaluations at ``volume`` on the host of ``speed``.

    None when the host has not rendered the card, or the evaluation count is
    unknown: the sampler is one the studio cannot count on this card.
    """
    if speed is None or passes is None:
        return None
    return int(
        speed.start_seconds
        + passes * seconds_per_pass(speed, volume)
        + speed.tail_seconds
    )


def estimate_basis(speed: HostSpeed | None) -> str:
    """What an estimate rests on, in the operator's words."""
    if speed is None:
        return "no estimate until this host finishes a render of this card"
    renders = f"{speed.renders} render{'' if speed.renders == 1 else 's'}"
    return f"learned from {renders} on {speed.host}"[:128]


@final
class TimingLog:
    """The finished renders the studio learns speed from, in a file beside them.

    Bounded to the newest ``MAX_TIMINGS``. A file that is missing, unreadable,
    or holds entries this release cannot read costs only what it held: the
    estimate relearns from the next render.
    """

    def __init__(self, path: Path) -> None:
        """Read the log, keeping every entry that still validates."""
        self._path = path
        self._lock = threading.Lock()
        self._timings: list[Timing] = []
        try:
            stored: object = json.loads(path.read_text())
        except (OSError, ValueError):
            return
        if not isinstance(stored, list):
            return
        for entry in cast(list[object], stored)[-MAX_TIMINGS:]:
            try:
                self._timings.append(Timing.model_validate(entry))
            except ValidationError:
                continue

    def timings(self) -> tuple[Timing, ...]:
        """Every remembered render, oldest first."""
        with self._lock:
            return tuple(self._timings)

    def record(self, timing: Timing) -> None:
        """Remember one finished render once; ``OSError`` if it cannot be written."""
        with self._lock:
            if any(entry.job_id == timing.job_id for entry in self._timings):
                return
            updated = [*self._timings, timing][-MAX_TIMINGS:]
            body = json.dumps([entry.model_dump(mode="json") for entry in updated])
            temporary = self._path.with_suffix(".part")
            try:
                temporary.write_text(body)
                temporary.replace(self._path)
            except OSError:
                temporary.unlink(missing_ok=True)
                raise
            self._timings = updated
