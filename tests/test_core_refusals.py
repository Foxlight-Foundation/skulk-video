"""What a person is told when Skulk or the planner refuses a render."""

from pathlib import Path

import httpx
import pytest

from foxlight_video_studio.contracts import RenderRequest
from foxlight_video_studio.planning import PlanError, plan_render
from foxlight_video_studio.refusals import core_refusal, job_failure
from foxlight_video_studio.render import failure_reason
from foxlight_video_studio.skulk_api import (
    ApiError,
    ContentMismatch,
    ContentTooLarge,
    JobUnknown,
    SkulkApi,
    SubmissionRejected,
)
from tests.test_ltx import ltx_model, placement


def test_a_core_refusal_says_what_to_change_in_the_pages_words() -> None:
    said = core_refusal(400, "Lightricks/LTX-2.5-x does not serve the fl2va mode")
    assert said.startswith("Skulk refused the render: ")
    assert "Frames mode" in said and "fl2va" not in said
    assert said.endswith("Change the shot and Plan again")
    # Anything that looks like a path or an address is not repeated.
    redacted = core_refusal(400, "cannot read /var/lib/skulk/models/x.safetensors")
    assert "/var/lib" not in redacted
    # A long reason is cut at a word, and what to do still ends the line.
    long = core_refusal(400, "the shot " + "asks for far too much " * 30)
    assert long.endswith("Change the shot and Plan again") and "…" in long
    assert len(long) <= 256
    # A refusal without a reason still says what to do.
    assert "Plan again" in core_refusal(422, None)


def test_a_busy_skulk_is_said_as_busy_not_as_a_bad_shot() -> None:
    said = core_refusal(
        503,
        "this node already has 8 video jobs in flight; retry when one finishes",
    )
    assert said.startswith("Skulk is busy: this node already has 8 video jobs")
    assert said.endswith("Try again in a moment")


def test_only_cores_own_job_failures_are_said() -> None:
    assert job_failure("the render ended without output") == (
        "the render ended without a clip"
    )
    # Engine text can carry hosts and paths, so it is never repeated.
    assert job_failure("ComfyUI error at /home/kite/comfy/x.py line 4") is None
    assert (
        failure_reason(
            "job_failed", "the API session reset before the video was delivered"
        )
        == "Skulk restarted before the clip arrived"
    )
    assert (
        failure_reason("job_failed", "Traceback in /opt/engine")
        == "the render failed on the host"
    )


@pytest.mark.parametrize(
    ("status", "body", "definite"),
    [
        (400, {"detail": "size must be a multiple of 64"}, True),
        (
            503,
            {"detail": "this node already has 8 video jobs in flight"},
            True,
        ),
        (422, {"detail": [{"msg": "Field required"}]}, True),
        (502, {"detail": "bad gateway"}, False),
    ],
)
async def test_a_create_refusal_carries_its_status_and_reason(
    status: int, body: object, definite: bool
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json=body)

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    try:
        with pytest.raises(ApiError) as caught:
            await api.create_video({"model": "x", "prompt": "a fox"}, [])
    finally:
        await api.close()
    assert isinstance(caught.value, SubmissionRejected) is definite
    if isinstance(caught.value, SubmissionRejected):
        assert caught.value.status == status
        assert caught.value.detail is not None


async def test_an_unoffered_workflow_says_whether_another_card_offers_it() -> None:
    model = await ltx_model()
    other = model.model_copy(
        update={
            "id": "Lightricks/LTX-2.5-dev-comfy-int8",
            "video": model.video.model_copy(
                update={
                    "pipelines": (*model.video.pipelines, "hq_two_stage"),
                    "pipeline_modes": {
                        **model.video.pipeline_modes,
                        "hq_two_stage": ["t2va"],
                    },
                }
            ),
        }
    )
    nodes, placed = placement(model)
    request = RenderRequest(prompt="a fox", seconds=2, pipeline="hq_two_stage")
    if "hq_two_stage" in model.video.pipelines:
        pytest.skip("the fixture card already offers high quality")
    with pytest.raises(PlanError) as alone:
        plan_render(request, [model], nodes, placed, default_model=model.id)
    assert "High quality · two stages is not offered for Text mode shots" in str(
        alone.value
    )
    assert "hq_two_stage" not in str(alone.value)
    with pytest.raises(PlanError, match="Another card in the model menu offers it"):
        plan_render(request, [model, other], nodes, placed, default_model=model.id)


def test_a_collection_names_its_cause_and_retries_only_what_can_clear() -> None:
    import errno

    from foxlight_video_studio.render import (
        RenderPathRefused,
        collect_cause,
        transient_collect_error,
    )

    full = OSError(errno.ENOSPC, "No space left on device")
    assert collect_cause(full) == "the Studio's disk is full"
    assert transient_collect_error(full)
    assert transient_collect_error(ApiError("the Skulk API could not be reached"))
    linked = RenderPathRefused("a render path is a link and cannot be published to")
    assert not transient_collect_error(linked)
    # Content the API no longer holds cannot come back; the worker moves on.
    mismatch = ContentMismatch("downloaded content does not match the job's digest")
    assert not transient_collect_error(mismatch)
    large = ContentTooLarge("video content exceeds the studio's bound")
    assert not transient_collect_error(large)
    assert (
        collect_cause(large) == "the finished clip is larger than the Studio collects"
    )
    gone = JobUnknown("the job's content is gone")
    assert not transient_collect_error(gone)
    assert collect_cause(gone) == "Skulk no longer holds the finished clip"
    assert not transient_collect_error(
        ValueError("completed job carries no output facts")
    )
    assert (
        collect_cause(ValueError("x"))
        == "the finished clip did not match what Skulk reported"
    )


async def test_a_clip_that_is_not_the_declared_one_fails_at_once(
    tmp_path: Path,
) -> None:
    import hashlib

    from foxlight_video_studio.render import SkulkRenderAdapter

    downloads: list[str] = []

    def respond(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/content"):
            downloads.append(request.url.path)
            return httpx.Response(200, content=b"not the clip")
        if request.url.path == "/state":
            return httpx.Response(200, json={})
        return httpx.Response(
            200,
            json={
                "id": "job",
                "model": "m",
                "status": "completed",
                "output": {
                    "sha256": hashlib.sha256(b"the clip").hexdigest(),
                    "size_bytes": 8,
                    "width": 512,
                    "height": 512,
                    "frame_count": 49,
                    "fps": 24,
                    "seconds": 49 / 24,
                },
            },
        )

    async with httpx.AsyncClient(
        base_url="http://test", transport=httpx.MockTransport(respond)
    ) as client:
        adapter = SkulkRenderAdapter(
            SkulkApi("http://test", client),
            assets=tmp_path / "assets",
            renders=tmp_path / "renders",
            default_model=None,
        )
        state, *_ = await adapter.observe("job")
    # Fetching the same immutable content again cannot match: one download,
    # and the take fails rather than reporting collection again.
    assert state == "failed" and len(downloads) == 1
