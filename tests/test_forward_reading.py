"""A card from a newer Core inside the Studio's Skulk range still reads."""

import json

from foxlight_video_studio.skulk_api import VideoModel
from tests.test_ltx import ltx_model


async def test_unknown_guidance_terms_and_edit_operations_read_past() -> None:
    """New guidance terms are dropped and a third edit operation is kept unread."""
    payload = (
        await ltx_model("Lightricks--LTX-2.5-distilled-comfy-int8.toml")
    ).model_dump(mode="json")
    video = payload["video"]
    video["guidance"] = {"video_cfg": 4.0, "future_term": 2.0}
    video["editing"] = ["retake", "extend", "inpaint"]
    pipeline = next(iter(video.get("pipelines") or ["distilled_two_stage"]))
    video["pipeline_defaults"] = {
        pipeline: {
            "base_steps": 8,
            "sampler": "euler",
            "sampling_stage_steps": [8, 3],
            "guidance": {"video_cfg": 4.0, "future_term": 2.0},
        }
    }
    model = VideoModel.model_validate_json(json.dumps(payload))
    assert model.video.guidance is not None
    assert model.video.guidance.video_cfg == 4.0
    assert "inpaint" in model.video.editing
    defaults = model.video.known_workflow_defaults()
    assert all(
        entry.guidance is None or entry.guidance.video_cfg == 4.0
        for entry in defaults.values()
    )
