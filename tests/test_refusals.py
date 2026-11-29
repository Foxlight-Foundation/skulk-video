"""A refused request names the setting to change, in the page's words."""

import json

import pytest
from pydantic import ValidationError

from foxlight_video_studio.contracts import RenderRequest
from foxlight_video_studio.refusals import MAX_LENGTH, plain_refusal


def refusal(payload: object) -> str:
    """The refusal for a payload read as the page sends it: JSON."""
    with pytest.raises(ValidationError) as caught:
        RenderRequest.model_validate_json(json.dumps(payload))
    return plain_refusal(caught.value)


def test_an_empty_scene_prompt_says_which_text_is_missing() -> None:
    text = refusal(
        {
            "prompt": "a fox at dawn",
            "prompt_relay": {
                "segments": [
                    {"prompt": "", "length": 1},
                    {"prompt": "dusk", "length": 1},
                ]
            },
        }
    )
    assert text == "each scene prompt needs some text"


def test_a_retake_ending_before_it_starts_says_so_plainly() -> None:
    text = refusal(
        {
            "prompt": "a fox at dawn",
            "editing": {
                "operation": "retake",
                "start_seconds": 3.0,
                "end_seconds": 2.0,
            },
        }
    )
    assert text == "a retake needs its start time before its end time"
    assert "start_seconds" not in text


def test_a_canvas_written_with_a_times_sign_shows_the_form_to_use() -> None:
    text = refusal({"prompt": "a fox at dawn", "size": "512×512"})
    assert text.startswith("write the canvas size as width x height in pixels")


def test_a_bound_names_the_setting_and_the_limit() -> None:
    assert (
        refusal({"prompt": "a fox at dawn", "steps": 0}) == "the steps: use at least 1"
    )
    assert (
        refusal({"prompt": "a fox at dawn", "steps": 500})
        == "the steps: use at most 100"
    )
    assert refusal({"prompt": ""}) == "the prompt: add some text"


def test_every_refusal_is_one_short_line_without_internal_names() -> None:
    for payload in (
        {"prompt": "a fox", "steps": "many"},
        {"prompt": "a fox", "seed": -1},
        {"prompt": "a fox", "unknown_field": True},
    ):
        text = refusal(payload)
        assert 0 < len(text) <= MAX_LENGTH
        assert "\n" not in text
        assert not text.endswith(".")
        assert "_" not in text.split(":")[0]


def test_an_unlisted_validator_message_names_fields_in_the_page_words() -> None:
    text = refusal(
        {
            "prompt": "a fox at dawn",
            "references": [{"role": "control", "asset_sha256": "a" * 64}],
            "control_start": 0.8,
            "control_end": 0.2,
        }
    )
    assert text == "follow from must come before follow until"
    assert "_" not in text
