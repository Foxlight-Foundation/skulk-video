"""Plain sentences for requests the Studio's contracts refuse.

A refused request used to answer only "the request is not valid", so a
person could not tell which setting to change. The first problem is enough to
act on: each sentence names the setting in the page's words and what it
needs. Sentences follow the Studio's other refusals: lowercase, no full stop,
short enough for one line.
"""

import re
from typing import Final

from pydantic import ValidationError

MAX_LENGTH: Final = 256
"""The longest refusal the page shows on one line."""

_SETTINGS: Final = {
    "prompt": "the prompt",
    "negative_prompt": "the negative prompt",
    "seconds": "the length",
    "size": "the canvas size",
    "canvas": "the canvas",
    "aspect_ratio": "the frame shape",
    "seed": "the seed",
    "steps": "the steps",
    "start_seconds": "the start time",
    "end_seconds": "the end time",
    "length": "a scene's share of the clip",
    "segments": "the scene prompts",
    "generated_keyframe_interval": "the generated keyframe interval",
    "duration_min_seconds": "the shortest automatic length",
    "at_seconds": "the keyframe time",
    "references": "the references",
}
"""Contract field names, as the page labels the settings they hold."""

_SPECIFIC: Final = (
    (
        ("prompt_relay", "prompt"),
        "string_too_short",
        "each scene prompt needs some text",
    ),
    (
        ("prompt_relay", "segments"),
        "too_short",
        "scene prompts need at least two scenes",
    ),
    (("prompt_relay", "segments"), "too_long", "use at most eight scene prompts"),
    (
        ("size",),
        "string_pattern_mismatch",
        "write the canvas size as width x height in pixels, for example 768x512",
    ),
)
"""Problems whose fix is clearer said outright than derived from the field."""

_VALIDATORS: Final = {
    "retake requires start_seconds before end_seconds": (
        "a retake needs its start time before its end time"
    ),
    "extend accepts no retake region or audio preservation": (
        "extending a clip takes no retake region and always makes new audio"
    ),
    "a source clip is read only behind a mask": (
        "a source clip is used only with a painted region or a retake: remove it,"
        " or choose an editing workflow"
    ),
}
"""Contract validator messages that name internal fields, in the page's words."""


def _bound(kind: str, context: dict[str, object]) -> str | None:
    """What a numeric or length bound asks for, or None when it is not one."""
    words = {
        "greater_than_equal": ("ge", "use at least {}"),
        "greater_than": ("gt", "use more than {}"),
        "less_than_equal": ("le", "use at most {}"),
        "less_than": ("lt", "use less than {}"),
        "string_too_long": ("max_length", "use at most {} characters"),
        "string_too_short": ("min_length", "add some text"),
    }
    if kind not in words:
        return None
    key, template = words[kind]
    value = context.get(key)
    return template.format(value) if value is not None else None


_FIELD: Final = re.compile(r"\b[a-z]+(?:_[a-z0-9]+)+\b")
"""A contract field name inside a validator message, such as control_start."""

_FIELD_WORDS: Final = {
    "control_start": "follow from",
    "control_end": "follow until",
    "control_strength": "follow strength",
    "control_kind": "what the shot follows",
    "at_seconds": "keyframe time",
    "start_seconds": "start time",
    "end_seconds": "end time",
    "aspect_ratio": "frame shape",
    "duration_min_seconds": "shortest automatic length",
}
"""Field names validators mention, as the page labels them."""


def _words(text: str) -> str:
    """A validator message with its field names in the page's words."""
    return _FIELD.sub(
        lambda match: _FIELD_WORDS.get(
            match.group(0), match.group(0).replace("_", " ")
        ),
        text,
    )


def _line(text: str) -> str:
    """One refusal line: trimmed, no full stop, within the page's length."""
    return text.strip().rstrip(".")[:MAX_LENGTH]


def plain_refusal(error: ValidationError) -> str:
    """One plain sentence for the first problem in a refused request.

    Args:
        error: The contract validation error raised while reading the request.

    Returns:
        A short lowercase sentence naming the setting and what it needs.
    """
    problems = error.errors(include_url=False, include_input=False)
    if not problems:
        return "check the shot's settings and try again"
    first = problems[0]
    path = tuple(part for part in first.get("loc", ()) if isinstance(part, str))
    kind = str(first.get("type", ""))
    for parts, wanted, sentence in _SPECIFIC:
        if kind == wanted and all(part in path for part in parts):
            return sentence
    message = str(first.get("msg", ""))
    if kind == "value_error":
        text = message.removeprefix("Value error, ")
        return _line(_VALIDATORS.get(text, _words(text)))
    setting = next((part for part in reversed(path) if part in _SETTINGS), None)
    label = _SETTINGS[setting] if setting is not None else "a setting"
    raw_context = first.get("ctx")
    context = dict(raw_context) if isinstance(raw_context, dict) else {}
    need = _bound(kind, context)
    if need is not None:
        return _line(f"{label}: {need}")
    detail = message[:1].lower() + message[1:] if message else "it is not valid"
    return _line(f"check {label}: {detail}")


MODE_WORDS: Final = {"t2va": "Text", "fl2va": "Frames", "ref2va": "References"}
"""Generation modes as the page's mode control names them."""

WORKFLOW_WORDS: Final = {
    "distilled_two_stage": "Distilled · two stages",
    "dev_two_stage": "Dev · two stages",
    "hq_two_stage": "High quality · two stages",
    "retake": "Retake a region",
    "extend": "Extend a clip",
    "dfr": "Detailing with DFR",
    "motion_tracks": "Motion paths",
    "inpaint": "Inpaint or expand a clip",
}
"""LTX workflows as the page's workflow list names them."""

DECODER_WORDS: Final = {"convolutional": "standard", "diffusion": "diffusion"}
"""LTX video decoders as the page names them."""

FEATURE_WORDS: Final = {
    "hq_two_stage": "high quality",
    "dfr": "detailing",
    "audio_conditioning": "source audio",
    "retake": "retakes",
    "extend": "extensions",
    "prompt_relay": "scene prompts",
    "union_control": "Union guides",
    "motion_tracks": "motion paths",
    "inpaint": "inpainting",
}
"""Renderer features a workflow needs, in plain words."""


def mode_word(mode: str) -> str:
    """A generation mode as the page names it: `Frames mode`."""
    return f"{MODE_WORDS.get(mode, mode)} mode"


def listed(words: list[str]) -> str:
    """Words joined as a sentence lists them: `a, b and c`."""
    if len(words) <= 1:
        return "".join(words)
    return f"{', '.join(words[:-1])} and {words[-1]}"


_REASON_LENGTH: Final = 180
"""The most of Core's own reason said, leaving room for what to do."""

_PATHLIKE: Final = re.compile(r"(?:[A-Za-z]:)?(?:/[\w.@~+-]+){2,}/?|https?://\S+")

_CORE_FAILURES: Final = {
    "the request required an audio track and the render has none": (
        "the render came back without the audio track the shot asked for"
    ),
    "the render ended without output": "the render ended without a clip",
    "the generation command could not be sent": (
        "Skulk could not send the render to its host"
    ),
    "the finished video was never delivered to the API node": (
        "the finished clip never reached the Studio's host"
    ),
    "the delivered video does not match its manifest": (
        "the finished clip arrived damaged"
    ),
    "the delivered thumbnail does not match its manifest": (
        "the finished clip's still arrived damaged"
    ),
    "the API session reset before the video was delivered": (
        "Skulk restarted before the clip arrived"
    ),
    "video output delivery failed": "the finished clip could not be delivered",
}
"""Core's own fixed job failures, which carry no host detail, in plain words."""


def job_failure(message: object) -> str | None:
    """A known Core job failure in plain words, or None for any other text.

    Engine messages can carry hosts, paths or request details, so only
    Core's own fixed sentences are said; anything else stays generic.
    """
    if not isinstance(message, str):
        return None
    return _CORE_FAILURES.get(message.strip())


def core_refusal(status: int, detail: str | None) -> str:
    """What to tell a person when Core refused to create a render.

    Core's create refusals describe the request against the card (a canvas
    multiple, a length range, the references allowed), so they are said, in
    the page's words for modes, bounded, and with anything that looks like a
    path or address removed. A 503 is Skulk declining for now, not the shot.
    """
    text = (detail or "").strip()
    for code, word in MODE_WORDS.items():
        text = re.sub(rf"\bthe {code} mode\b", f"{word} mode", text)
        text = re.sub(rf"\b{code}\b", f"{word} mode", text)
    text = _PATHLIKE.sub("…", text)
    # The reason is bounded on its own, at a word, so the sentence that says
    # what to do always survives the line's bound.
    if len(text) > _REASON_LENGTH:
        text = text[:_REASON_LENGTH].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    if status == 503:
        reason = text or "it has as many renders in flight as it takes"
        return _line(f"Skulk is busy: {reason}. Try again in a moment")
    if not text:
        return (
            "Skulk refused the render; the plan no longer matches what the card "
            "accepts. Plan again"
        )
    return _line(f"Skulk refused the render: {text}. Change the shot and Plan again")
