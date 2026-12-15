"""Video Studio child: planning against card truth, durable renders, readiness."""

import asyncio
import hashlib
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import JsonValue, ValidationError
from skulk_capability_nodes.contracts import Invoke, Manifest, Startup
from skulk_capability_nodes.operations import OperationStatus
from skulk_capability_nodes.storage import executable_digest

from foxlight_video_studio.child import Studio, scope_for
from foxlight_video_studio.contracts import (
    ASSETS_ID,
    PLAN_ID,
    READINESS_ID,
    REFINE_ID,
    RENDER_ID,
    TAKES_ID,
    ReadinessReport,
    Reference,
    RenderPlan,
    RenderRequest,
    RenderResult,
    StudioSettings,
    TakesReport,
    build_descriptors,
    build_manifest,
)
from foxlight_video_studio.planning import (
    PlanError,
    choose_canvas,
    frame_count,
    plan_render,
)
from foxlight_video_studio.skulk_api import (
    ApiError,
    FleetNode,
    PlacedModel,
    SkulkApi,
    SubmissionRejected,
    UnusableReply,
    VideoModel,
)

H3 = "Comfy-Org/MiniMax-H3-FL2VA-comfy-int8"
REF = "Comfy-Org/MiniMax-H3-Ref2VA-comfy-int8"

CATALOG: list[dict[str, Any]] = [
    {"id": "mlx-community/text", "video": None, "license": None},
    {
        "id": H3,
        "video": {
            "modes": ["t2va", "fl2va"],
            "min_seconds": 4,
            "max_seconds": 15,
            "fps": 24,
            "frame_grid_multiple": 17,
            "frame_grid_offset": 5,
            "canvas_multiple": 32,
            "default_short_edge": 768,
            "max_pixels": 1032192,
            "aspect_ratios": ["16:9", "1:1"],
            "audio_output": True,
            "default_steps": 20,
            "adapters": [
                {
                    "name": "turbo_fl2v_8step",
                    "modes": ["t2va", "fl2va"],
                    "steps": 8,
                    "strength": 1.0,
                },
                {
                    "name": "turbo_fl2v_4step_768p",
                    "modes": ["t2va", "fl2va"],
                    "steps": 4,
                    "strength": 1.0,
                },
            ],
        },
        "license": {
            "name": "MiniMax H3 Community License Agreement",
            "notice": "Regional.",
            "display_name": "MiniMax H3",
        },
    },
    {
        "id": REF,
        "video": {
            "modes": ["ref2va"],
            "min_seconds": 4,
            "max_seconds": 15,
            "fps": 24,
            "frame_grid_multiple": 17,
            "frame_grid_offset": 5,
            "canvas_multiple": 32,
            "default_short_edge": 768,
            "max_pixels": 1032192,
            "audio_output": True,
            "default_steps": 20,
            "adapters": [
                {"name": "turbo_ref2v_4step", "modes": ["ref2va"], "steps": 4}
            ],
        },
        "license": {
            "name": "MiniMax H3 Community License Agreement",
            "display_name": "MiniMax H3",
        },
    },
]


def _models() -> list[VideoModel]:
    return [VideoModel.model_validate(entry) for entry in CATALOG if entry["video"]]


def _fleet(placed: bool = True) -> tuple[list[FleetNode], list[PlacedModel]]:
    nodes = [
        FleetNode(
            node_id="n-render",
            friendly_name="render-host",
            backends=["comfy", "comfy-rocm", "llama_server-vulkan"],
        ),
        FleetNode(node_id="n-mgmt", friendly_name="management", backends=[]),
    ]
    instances = (
        [PlacedModel(model_id=H3, node_ids=["n-render"], ready=True)] if placed else []
    )
    return nodes, instances


def _state(placed: bool = True) -> dict[str, Any]:
    """The pinned /state shape: tagged instance bodies, nodeToRunner, a runners map."""
    nodes, instances = _fleet(placed)
    return {
        "nodeIdentities": {
            node.node_id: {"friendlyName": node.friendly_name} for node in nodes
        },
        "nodeResources": {node.node_id: {"backends": node.backends} for node in nodes},
        # The capability host's interfaces as Skulk lists them: loopback, a
        # link-local Thunderbolt bridge, the LAN, and the tailnet overlay.
        "nodeNetwork": {
            "transport": {
                "interfaces": [
                    {
                        "name": "lo0",
                        "ipAddress": "127.0.0.1",
                        "interfaceType": "unknown",
                    },
                    {
                        "name": "en2",
                        "ipAddress": "169.254.47.226",
                        "interfaceType": "thunderbolt",
                    },
                    {
                        "name": "en0",
                        "ipAddress": "192.168.5.7",
                        "interfaceType": "ethernet",
                    },
                    {
                        "name": "utun2",
                        "ipAddress": "100.101.1.2",
                        "interfaceType": "unknown",
                    },
                ]
            }
        },
        "instances": {
            f"inst-{index}": {
                "MlxRingInstance": {
                    "instanceId": f"inst-{index}",
                    "systemRole": None,
                    "shardAssignments": {
                        "modelId": instance.model_id,
                        "nodeToRunner": {
                            node_id: f"runner-{index}-{node_id}"
                            for node_id in instance.node_ids
                        },
                        "runnerToShard": {},
                    },
                }
            }
            for index, instance in enumerate(instances)
        },
        "runners": {
            f"runner-{index}-{node_id}": {"RunnerReady": {}}
            if instance.ready
            else "RunnerLoading"
            for index, instance in enumerate(instances)
            for node_id in instance.node_ids
        },
    }


class FakeSkulk:
    """An in-process `/v1/videos` that completes after a few polls."""

    def __init__(self, *, placed: bool = True, fail: bool = False) -> None:
        self.placed = placed
        self.fail = fail
        self.jobs: dict[str, dict[str, Any]] = {}
        self.created: list[dict[str, Any]] = []
        self.multipart_bodies: list[bytes] = []
        self.polls = 0
        self.cancelled: list[str] = []
        self.clip = b"\x00\x00\x00\x18ftypisom" + b"\x00" * 64
        self.thumbnail = b"\xff\xd8\xff" + b"\x00" * 16

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/v1/models":
            return httpx.Response(200, json={"object": "list", "data": CATALOG})
        if path == "/state":
            return httpx.Response(200, json=_state(self.placed))
        if path == "/v1/videos" and request.method == "POST":
            body = (
                json.loads(request.content)
                if request.headers.get("content-type", "").startswith(
                    "application/json"
                )
                else {"multipart": True}
            )
            if body.get("multipart"):
                self.multipart_bodies.append(request.content)
            self.created.append(body)
            job_id = f"job-{len(self.created)}"
            self.jobs[job_id] = {
                "id": job_id,
                "object": "video",
                "status": "queued",
                "progress": 0,
            }
            return httpx.Response(200, json=self.jobs[job_id])
        if path.startswith("/v1/videos/") and path.endswith("/cancel"):
            job_id = path.split("/")[3]
            self.cancelled.append(job_id)
            self.jobs[job_id].update(status="cancelled")
            return httpx.Response(200, json=self.jobs[job_id])
        if path.startswith("/v1/videos/") and path.endswith("/content"):
            job_id = path.split("/")[3]
            variant = request.url.params.get("variant", "video")
            return httpx.Response(
                200, content=self.clip if variant == "video" else self.thumbnail
            )
        if path.startswith("/v1/videos/"):
            job_id = path.split("/")[3]
            job = self.jobs.get(job_id)
            if job is None:
                return httpx.Response(404, json={"error": "unknown"})
            if job["status"] in ("queued", "in_progress"):
                self.polls += 1
                if self.fail and self.polls >= 2:
                    job.update(
                        status="failed",
                        error={
                            "code": "job_failed",
                            "message": "sampler exploded at http://private",
                        },
                    )
                elif self.polls >= 3:
                    job.update(
                        status="completed",
                        progress=100,
                        stage="uploading",
                        output={
                            "sha256": hashlib.sha256(self.clip).hexdigest(),
                            "size_bytes": len(self.clip),
                            "width": 768,
                            "height": 768,
                            "frame_count": 107,
                            "fps": 24,
                            "seconds": 4.458,
                            "audio_sample_rate": 32000,
                            "audio_channels": 2,
                            "has_thumbnail": True,
                            "thumbnail_sha256": hashlib.sha256(
                                self.thumbnail
                            ).hexdigest(),
                        },
                        stats={
                            "steps": 8,
                            "seconds_per_step": 0.5,
                            "total_generation_time": 4.0,
                        },
                    )
                else:
                    job.update(
                        status="in_progress", progress=self.polls * 30, stage="sampling"
                    )
            return httpx.Response(200, json=job)
        return httpx.Response(404)

    def api(self) -> SkulkApi:
        transport = httpx.MockTransport(self.handler)
        return SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(transport=transport, base_url="http://skulk.test"),
        )


async def eventually(predicate: Callable[[], bool], seconds: float = 5.0) -> None:
    for _ in range(int(seconds / 0.01)):
        if predicate():
            return
        await asyncio.sleep(0.01)
    raise AssertionError("condition not met within the deadline")


def test_manifest_is_the_video_studio_shape() -> None:
    """Title, two link surfaces, an operation descriptor with bounds, governed."""
    manifest = build_manifest(executable="/tmp/bundle.pyz", executable_sha256="0" * 64)
    assert manifest.title == "Skulk Video Studio" and manifest.effect == "governed"
    assert [surface.kind for surface in manifest.surfaces] == ["link", "link"]
    assert manifest.operations is not None and manifest.preflight_profile == "local"
    assert {d.id for d in manifest.descriptors} == {
        PLAN_ID,
        RENDER_ID,
        READINESS_ID,
        REFINE_ID,
        ASSETS_ID,
        TAKES_ID,
    }
    assert (
        manifest.steward[0].behavior == "operation"
        and manifest.steward[0].provider_selection is None
    )
    assert [exposure.risk for exposure in manifest.steward] == ["effect", "effect"]
    assert manifest.steward[1].qualified_id == f"{REFINE_ID}@1.0.0"
    assert "MiniMax H3" in manifest.surfaces[0].title
    assert Manifest.model_validate_json(manifest.model_dump_json()) == manifest
    assert build_descriptors() == manifest.descriptors


def test_plan_resolves_mode_adapter_canvas_frames_and_host() -> None:
    """A bare prompt becomes a fastest-adapter text render on the placed card's host."""
    nodes, placed = _fleet()
    plan = plan_render(
        RenderRequest(prompt="a fox"), _models(), nodes, placed, default_model=None
    )
    assert (
        plan.model == H3 and plan.mode == "t2va" and plan.display_name == "MiniMax H3"
    )
    assert (plan.adapter, plan.steps) == ("turbo_fl2v_4step_768p", 4)
    assert (plan.width, plan.height, plan.seconds, plan.frames) == (768, 768, 4, 107)
    assert (plan.render_host, plan.lane) == ("render-host", "comfy-rocm")
    # Nothing has rendered on this host yet, so nothing is priced.
    assert plan.estimated_seconds is None and plan.warnings == ()
    assert plan.license_notice == "Regional."
    # The digest binds every resolved field.
    other = plan_render(
        RenderRequest(prompt="a fox", seed=7),
        _models(),
        nodes,
        placed,
        default_model=None,
    )
    assert other.plan_digest != plan.plan_digest


def test_a_draft_canvas_renders_the_ratio_at_the_draft_edge() -> None:
    """A draft is the shot's own ratio at a shorter edge: cheaper, a new
    digest, and said on the plan; an exact size and an edge contradict."""
    from foxlight_video_studio.contracts import Timing
    from tests.test_engine_settings import (
        _published,  # pyright: ignore[reportPrivateUsage]
    )

    nodes, placed = _fleet()
    # One render this host has finished, so the two canvases are priced.
    seen = Timing(
        job_id="seen",
        host_key="render-host",
        host="render-host",
        model=H3,
        width=768,
        height=768,
        frames=107,
        steps=4,
        passes=4,
        sampling_seconds=40.0,
        total_seconds=45.0,
        finished_at=0,
    )
    trained = plan_render(
        RenderRequest(prompt="a fox", aspect_ratio="16:9"),
        _published(),
        nodes,
        placed,
        default_model=None,
        timings=[seen],
    )
    draft = plan_render(
        RenderRequest(prompt="a fox", aspect_ratio="16:9", canvas="draft"),
        _published(),
        nodes,
        placed,
        default_model=None,
        timings=[seen],
    )
    # The card's pixel budget fits the trained 16:9 canvas at 1344x768.
    assert (trained.width, trained.height, trained.canvas_edge) == (
        1344,
        768,
        "trained",
    )
    # 480 x 16/9 is 853.3, which lands on the card's multiple of 32 at 864.
    assert (draft.width, draft.height, draft.canvas_edge) == (864, 480, "draft")
    assert draft.plan_digest != trained.plan_digest
    assert draft.estimated_seconds is not None and trained.estimated_seconds is not None
    assert draft.estimated_seconds < trained.estimated_seconds
    exact = plan_render(
        RenderRequest(prompt="a fox", size="864x480"),
        _published(),
        nodes,
        placed,
        default_model=None,
    )
    # The same canvas by either route is the same render.
    assert exact.canvas_edge is None
    assert exact.plan_digest == draft.plan_digest
    with pytest.raises(ValidationError, match="exact size or a canvas edge"):
        RenderRequest(prompt="a fox", size="864x480", canvas="draft")


def test_plan_derives_modes_from_references_and_refuses_what_the_card_cannot() -> None:
    nodes, placed = _fleet()
    first = Reference(role="first_frame", asset_sha256="a" * 64)
    reference = Reference(role="reference", asset_sha256="b" * 64)
    keyframe = plan_render(
        RenderRequest(prompt="p", references=(first,)),
        _models(),
        nodes,
        placed,
        default_model=None,
    )
    assert keyframe.mode == "fl2va" and keyframe.model == H3
    referenced = plan_render(
        RenderRequest(prompt="p", references=(first, reference)),
        _models(),
        nodes,
        placed,
        default_model=None,
    )
    assert (
        referenced.mode == "ref2va"
        and referenced.model == REF
        and referenced.adapter == "turbo_ref2v_4step"
    )
    assert "not placed" in referenced.warnings[0]
    # The keyframe card's turbo adapter carried into a reference shot (the
    # page keeps the quality when a reference is attached) is dropped with
    # its steps, the reference card's own adapter chosen, and the plan says
    # so first; a name no card offers is still a refusal.
    carried = plan_render(
        RenderRequest(
            prompt="p",
            references=(first, reference),
            lora="turbo_fl2v_4step_768p",
            steps=4,
            lora_strength=0.6,
        ),
        _models(),
        nodes,
        placed,
        default_model=None,
    )
    assert carried.adapter == "turbo_ref2v_4step" and carried.steps == 4
    # The strength set for the dropped adapter goes with it.
    assert carried.adapter_strength == referenced.adapter_strength
    assert carried.warnings[0] == (
        "turbo_fl2v_4step_768p is not offered for ref2va on "
        f"{REF}; rendering with turbo_ref2v_4step (4 steps) instead"
    )
    assert carried.plan_digest == referenced.plan_digest
    with pytest.raises(PlanError, match="adapter"):
        plan_render(
            RenderRequest(prompt="p", references=(first, reference), lora="nope"),
            _models(),
            nodes,
            placed,
            default_model=None,
        )
    with pytest.raises(PlanError, match="does not render"):
        plan_render(
            RenderRequest(prompt="p", model=H3, mode="ref2va"),
            _models(),
            nodes,
            placed,
            default_model=None,
        )
    with pytest.raises(PlanError, match="clip length"):
        plan_render(
            RenderRequest(prompt="p", seconds=30),
            _models(),
            nodes,
            placed,
            default_model=None,
        )
    with pytest.raises(PlanError, match="adapter"):
        plan_render(
            RenderRequest(prompt="p", lora="missing"),
            _models(),
            nodes,
            placed,
            default_model=None,
        )
    with pytest.raises(PlanError, match="multiple of 32"):
        plan_render(
            RenderRequest(prompt="p", size="700x700"),
            _models(),
            nodes,
            placed,
            default_model=None,
        )
    with pytest.raises(ValidationError):
        RenderRequest(prompt="p", references=(first, first))


def test_canvas_follows_the_ratio_grid_and_pixel_budget() -> None:
    model = _models()[0]
    assert choose_canvas(RenderRequest(prompt="p", aspect_ratio="16:9"), model) == (
        1344,
        768,
    )
    assert choose_canvas(RenderRequest(prompt="p", aspect_ratio="9:16"), model) == (
        768,
        1344,
    )
    assert choose_canvas(RenderRequest(prompt="p", size="1280x704"), model) == (
        1280,
        704,
    )
    assert frame_count(4, model) == 107 and frame_count(15, model) == 362


async def test_render_operation_submits_once_and_brings_the_clip_home(
    tmp_path: Path,
) -> None:
    """start reserves, one job is posted, status mirrors it, the clip comes home."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox", "seed": 3}})
        )
        assert started.error is None and started.payload is not None
        status = OperationStatus.model_validate(started.payload)
        assert status.state == "queued"
        again = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox", "seed": 3}})
        )
        assert (
            again.payload is not None
            and again.payload["operation_id"] == status.operation_id
        )

        async def finished() -> OperationStatus | None:
            reply = await studio.invoke(
                _invoke(
                    RENDER_ID, {"op": "status", "operation_id": status.operation_id}
                )
            )
            assert reply.payload is not None
            current = OperationStatus.model_validate(reply.payload)
            return (
                current
                if current.state in ("succeeded", "failed", "cancelled")
                else None
            )

        final: OperationStatus | None = None
        for _ in range(500):
            final = await finished()
            if final is not None:
                break
            await asyncio.sleep(0.01)
        assert final is not None and final.state == "succeeded", final
        assert len(fake.created) == 1
        submitted = fake.created[0]
        assert submitted["model"] == H3 and submitted["lora"] == "turbo_fl2v_4step_768p"
        assert (
            submitted["size"] == "768x768"
            and submitted["seed"] == 3
            and submitted["steps"] == 4
        )
        # The engine settings go as the plan resolved them. This host publishes
        # no shifts, so none are sent and the model keeps its own.
        assert (submitted["sampler"], submitted["scheduler"]) == (
            "res_multistep",
            "simple",
        )
        assert "video_shift" not in submitted and "reference_fidelity" not in submitted
        assert final.result is not None
        result = RenderResult.model_validate(final.result)
        assert Path(result.video_path).read_bytes() == fake.clip
        assert (
            result.thumbnail_path is not None and Path(result.thumbnail_path).exists()
        )
        assert result.sha256 == hashlib.sha256(fake.clip).hexdigest()
        assert (result.frame_count, result.audio_channels, result.steps) == (107, 2, 8)
        listing = await studio.invoke(_invoke(RENDER_ID, {"op": "list"}))
        assert listing.payload is not None and listing.payload["active"] == 0
    finally:
        await studio.stop()


async def test_render_failure_is_operator_safe_and_cancel_reaches_the_api(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk(fail=True)
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "boom"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "succeeded"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "failed"
        # Backend message text never reaches the status; the code maps to a reason.
        assert final["error"] == "the render failed on the host"
    finally:
        await studio.stop()
    slow = FakeSkulk()
    slow.polls = -10_000  # never completes on its own
    studio = _studio(tmp_path / "second", slow)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "long"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        await eventually(lambda: bool(slow.jobs))
        cancelled = await studio.invoke(
            _invoke(RENDER_ID, {"op": "cancel", "operation_id": operation_id})
        )
        assert cancelled.error is None
        await eventually(lambda: slow.cancelled == ["job-1"])
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "cancelled":
                break
            await asyncio.sleep(0.01)
        else:
            raise AssertionError("cancel never became terminal")
    finally:
        await studio.stop()


async def test_start_without_a_placed_model_fails_without_a_job(tmp_path: Path) -> None:
    fake = FakeSkulk(placed=False)
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "failed":
                break
            await asyncio.sleep(0.01)
        else:
            raise AssertionError("start never failed")
        assert fake.created == []
        assert reply.payload["error"] == "the model is not placed on any node"
        assert reply.payload["submission"] == "pending"
    finally:
        await studio.stop()


async def test_plan_and_readiness_descriptors_answer_over_the_api(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    plan = await studio.invoke(
        _invoke(PLAN_ID, {"prompt": "a fox", "aspect_ratio": "16:9"})
    )
    assert plan.payload is not None
    resolved = RenderPlan.model_validate_json(json.dumps(plan.payload))
    assert (resolved.width, resolved.height) == (1344, 768)
    bad = await studio.invoke(_invoke(PLAN_ID, {"prompt": ""}))
    assert bad.error == "invalid_payload"
    ready = await studio.invoke(_invoke(READINESS_ID, {}))
    assert ready.payload is not None
    report = ReadinessReport.model_validate_json(json.dumps(ready.payload))
    assert report.ready and report.api_reachable and report.default_model == H3
    assert report.lanes[0].node == "render-host" and report.lanes[0].placed_models == (
        H3,
    )
    assert report.default_host == "render-host"
    unknown = await studio.invoke(_invoke("video.unknown", {}))
    assert unknown.error == "invalid_payload"
    await studio.stop()
    dark = _studio(tmp_path / "dark", FakeSkulk(placed=False))
    report = ReadinessReport.model_validate_json(
        json.dumps((await dark.invoke(_invoke(READINESS_ID, {}))).payload)
    )
    assert not report.ready and "not placed" in report.reasons[0]
    assert report.default_host is None
    await dark.stop()

    def unreachable(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    down = Studio(
        _startup(tmp_path / "down"),
        tmp_path / "down",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(unreachable), base_url="http://skulk.test"
            ),
        ),
    )
    report = ReadinessReport.model_validate_json(
        json.dumps((await down.invoke(_invoke(READINESS_ID, {}))).payload)
    )
    assert not report.ready and not report.api_reachable
    await down.stop()


async def test_restart_keeps_the_journal_and_reconciles_the_job(tmp_path: Path) -> None:
    """A second child on the same root observes the interrupted row to the end."""
    fake = FakeSkulk()
    fake.polls = -10_000
    studio = _studio(tmp_path, fake)
    await studio.start()
    started = await studio.invoke(
        _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox"}})
    )
    assert started.payload is not None
    operation_id = str(started.payload["operation_id"])
    await eventually(lambda: bool(fake.jobs))
    await studio.stop()
    fake.polls = 0
    restarted = _studio(tmp_path, fake)
    await restarted.start()
    try:
        for _ in range(500):
            reply = await restarted.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "succeeded":
                break
            await asyncio.sleep(0.01)
        else:
            raise AssertionError("interrupted render was not reconciled")
        assert len(fake.created) == 1
    finally:
        await restarted.stop()


def test_render_timeout_defaults_to_the_release_ceiling() -> None:
    # A default below the manifest ceiling cut real renders off: a 10 s clip
    # on a Strix APU samples for over two hours and was cancelled at 90%.
    manifest = build_manifest(executable="/tmp/bundle.pyz", executable_sha256="0" * 64)
    assert manifest.operations is not None
    assert (
        StudioSettings().render_timeout_seconds
        == manifest.operations.max_runtime_seconds
    )


def test_settings_schema_has_no_secret_fields() -> None:
    from skulk_capability_nodes.configuration import validate_schema

    validate_schema(StudioSettings.model_json_schema())
    assert StudioSettings().skulk_api_url == "http://127.0.0.1:52415"
    assert StudioSettings().page_reach == "fabric"
    with pytest.raises(ValidationError):
        StudioSettings(skulk_api_url="http://user@host:1/")
    with pytest.raises(ValidationError):
        StudioSettings(skulk_api_url="http://host:99999")
    with pytest.raises(ValidationError):
        StudioSettings(skulk_api_url="http://host:52415/v1")
    assert (
        StudioSettings(skulk_api_url="https://host:8443/").skulk_api_url
        == "https://host:8443"
    )


def _startup(
    root: Path, *, reach: str = "loopback", serve_host: str | None = None
) -> Startup:
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    executable = root / "bundle.pyz"
    executable.write_bytes(b"#!/usr/bin/env python3\n")
    manifest = build_manifest(
        executable=str(executable), executable_sha256=executable_digest(executable)
    )
    return Startup(
        socket=str(root / "socket"),
        token="0" * 64,
        node_id="studio-node",
        host_id="host",
        transport_id="transport",
        manifest=manifest,
        configuration={"skulk_api_url": "http://skulk.test", "page_reach": reach},
        serve_host=serve_host,
    )


def _studio(
    root: Path,
    fake: FakeSkulk,
    *,
    reach: str = "loopback",
    serve_host: str | None = None,
) -> Studio:
    startup = _startup(root, reach=reach, serve_host=serve_host)
    studio = Studio(startup, root / "data", fake.api())
    studio.runner.poll_seconds = 0.01
    assert studio.scope == scope_for("studio-node", startup.manifest, RENDER_ID)
    return studio


def _invoke(capability_id: str, payload: dict[str, JsonValue]) -> Invoke:
    return Invoke(
        call_id="call",
        capability_id=capability_id,
        version="1.0.0",
        descriptor_revision="0" * 16,
        remaining_seconds=10.0,
        payload=payload,
    )


def test_aspect_ratio_terms_must_be_positive() -> None:
    with pytest.raises(ValidationError):
        RenderRequest(prompt="p", aspect_ratio="1:0")
    with pytest.raises(ValidationError):
        RenderRequest(prompt="p", aspect_ratio="0:9")


async def test_start_refuses_a_plan_that_changed_since_review(tmp_path: Path) -> None:
    """A start bound to a reviewed digest renders exactly that plan or nothing."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        plan = await studio.invoke(_invoke(PLAN_ID, {"prompt": "a fox"}))
        assert plan.payload is not None
        digest = str(plan.payload["plan_digest"])
        # The catalog changes underneath: the default adapter disappears.
        CATALOG[1]["video"]["adapters"].pop()
        try:
            started = await studio.invoke(
                _invoke(
                    RENDER_ID,
                    {
                        "op": "start",
                        "input": {"prompt": "a fox", "plan_digest": digest},
                    },
                )
            )
            assert started.payload is not None
            operation_id = str(started.payload["operation_id"])
            for _ in range(500):
                reply = await studio.invoke(
                    _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
                )
                assert reply.payload is not None
                if reply.payload["state"] == "failed":
                    break
                await asyncio.sleep(0.01)
            else:
                raise AssertionError("a changed plan was not refused")
            assert reply.payload["error"] == "the plan changed since it was reviewed"
            assert fake.created == []
        finally:
            CATALOG[1]["video"]["adapters"].append(
                {
                    "name": "turbo_fl2v_4step_768p",
                    "modes": ["t2va", "fl2va"],
                    "steps": 4,
                    "strength": 1.0,
                }
            )
    finally:
        await studio.stop()


async def test_job_ids_are_validated_before_naming_files(tmp_path: Path) -> None:
    """Ids with separators never name files; a reply for another job is refused."""
    from foxlight_video_studio.skulk_api import ApiError

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/videos/good":
            return httpx.Response(200, json={"id": "other", "status": "queued"})
        return httpx.Response(200, json={"id": "../escape", "status": "queued"})

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    with pytest.raises(ApiError, match="valid job id"):
        await api.video("../escape")
    with pytest.raises(ApiError, match="another job"):
        await api.video("good")
    with pytest.raises(ApiError, match="not a usable job"):
        await api.create_video({"model": "m", "prompt": "p"}, [])
    await api.close()


@pytest.mark.parametrize("stuck_still", [False, True])
async def test_finished_clips_are_pruned_to_keep_renders(
    tmp_path: Path, stuck_still: bool
) -> None:
    fake = FakeSkulk()
    startup = _startup(tmp_path)
    studio = Studio(
        startup.model_copy(
            update={
                "configuration": {
                    "skulk_api_url": "http://skulk.test",
                    "keep_renders": 1,
                }
            }
        ),
        tmp_path / "data",
        fake.api(),
    )
    studio.runner.poll_seconds = 0.01
    await studio.start()
    try:
        for seed in (1, 2):
            fake.polls = 0
            started = await studio.invoke(
                _invoke(
                    RENDER_ID,
                    {"op": "start", "input": {"prompt": "a fox", "seed": seed}},
                )
            )
            assert started.payload is not None
            operation_id = str(started.payload["operation_id"])
            for _ in range(500):
                reply = await studio.invoke(
                    _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
                )
                assert reply.payload is not None
                if reply.payload["state"] == "succeeded":
                    break
                await asyncio.sleep(0.01)
            else:
                raise AssertionError("render did not finish")
            if stuck_still and seed == 1:
                # A still that will not go must not hide the clip that went.
                still = tmp_path / "data" / "renders" / "job-1.jpg"
                still.unlink(missing_ok=True)
                still.mkdir()
                (still / "held").write_bytes(b"x")
        renders = tmp_path / "data" / "renders"
        assert sorted(path.name for path in renders.glob("*.mp4")) == ["job-2.mp4"]
        assert (renders / "job-1.jpg").exists() == stuck_still
        # The take whose clip went says so through the marks, which survive a restart.
        assert studio.marks.pruned_jobs == frozenset({"job-1"})
        from foxlight_video_studio.takes import TakeMarks

        assert TakeMarks(tmp_path / "data" / "takes.json").pruned_jobs == frozenset(
            {"job-1"}
        )
    finally:
        await studio.stop()
    # An earlier release pruned clips without a mark; the next start names
    # them before a listing is served.
    marks_file = tmp_path / "data" / "takes.json"
    stored = json.loads(marks_file.read_text())
    stored["pruned"] = []
    marks_file.write_text(json.dumps(stored))
    again = Studio(
        startup.model_copy(
            update={
                "configuration": {
                    "skulk_api_url": "http://skulk.test",
                    "keep_renders": 1,
                }
            }
        ),
        tmp_path / "data",
        fake.api(),
    )
    await again.start()
    try:
        listed = await again.invoke(_invoke(TAKES_ID, {"op": "list"}))
        assert listed.payload is not None and listed.payload["pruned"] == ["job-1"]
    finally:
        await again.stop()


async def test_readiness_needs_the_default_model_on_a_video_lane(
    tmp_path: Path,
) -> None:
    """A ready placement on a node without a video engine does not count."""
    fake = FakeSkulk()
    original = _state

    def misplaced(placed: bool = True) -> dict[str, Any]:
        state = original(placed)
        body = state["instances"]["inst-0"]["MlxRingInstance"]
        body["shardAssignments"]["nodeToRunner"] = {"n-mgmt": "runner-0-n-render"}
        return state

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json=misplaced())
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    report = ReadinessReport.model_validate_json(
        json.dumps((await studio.invoke(_invoke(READINESS_ID, {}))).payload)
    )
    assert not report.ready and "not placed on a video engine" in report.reasons[0]
    await studio.stop()


async def test_readiness_says_a_default_card_still_loading_is_loading(
    tmp_path: Path,
) -> None:
    """A placement on a video lane that is not ready yet is coming up."""
    fake = FakeSkulk()
    state = _state()
    state["runners"] = {key: "RunnerLoading" for key in state["runners"]}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json=state)
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    report = ReadinessReport.model_validate_json(
        json.dumps((await studio.invoke(_invoke(READINESS_ID, {}))).payload)
    )
    assert not report.ready
    assert report.reasons[0].endswith("is still loading on render-host")
    await studio.stop()


async def test_readiness_says_a_failed_default_placement_needs_a_restart(
    tmp_path: Path,
) -> None:
    """A runner that failed is not coming up, so it is not called loading."""
    fake = FakeSkulk()
    state = _state()
    state["runners"] = {key: {"RunnerFailed": {}} for key in state["runners"]}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json=state)
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    report = ReadinessReport.model_validate_json(
        json.dumps((await studio.invoke(_invoke(READINESS_ID, {}))).payload)
    )
    assert report.reasons[0].endswith(
        "failed to load on render-host; restart it in Skulk"
    )
    # A failed placement holds nothing the page can render on.
    assert all(H3 not in lane.placed_models for lane in report.lanes)
    await studio.stop()


async def test_a_call_that_raises_unexpectedly_fails_only_that_call(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)

    async def boom(payload: dict[str, JsonValue]) -> RenderPlan:
        raise RuntimeError("unexpected")

    studio.plan = boom  # type: ignore[method-assign]
    reply = await studio.invoke(_invoke(PLAN_ID, {"prompt": "p"}))
    assert reply.error == "provider_error"
    ready = await studio.invoke(_invoke(READINESS_ID, {}))
    assert ready.error is None
    await studio.stop()


async def test_operation_plan_digest_is_the_one_a_start_accepts(tmp_path: Path) -> None:
    """The plan verb and the plan descriptor agree, so the reviewed digest starts."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        via_plan = await studio.invoke(_invoke(PLAN_ID, {"prompt": "a fox", "seed": 9}))
        via_verb = await studio.invoke(
            _invoke(RENDER_ID, {"op": "plan", "input": {"prompt": "a fox", "seed": 9}})
        )
        assert via_plan.payload is not None and via_verb.payload is not None
        digest = str(via_plan.payload["plan_digest"])
        assert via_verb.payload["plan_digest"] == digest
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {"prompt": "a fox", "seed": 9, "plan_digest": digest},
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "succeeded", final
    finally:
        await studio.stop()


def test_plan_digest_binds_placement_and_skips_unready_or_laneless() -> None:
    nodes, placed = _fleet()
    before = plan_render(
        RenderRequest(prompt="p"), _models(), nodes, placed, default_model=None
    )
    moved = [PlacedModel(model_id=H3, node_ids=["n-mgmt"], ready=True)]
    after = plan_render(
        RenderRequest(prompt="p"), _models(), nodes, moved, default_model=None
    )
    assert after.render_host is None and after.plan_digest != before.plan_digest
    unready = [PlacedModel(model_id=H3, node_ids=["n-render"], ready=False)]
    assert (
        plan_render(
            RenderRequest(prompt="p"), _models(), nodes, unready, default_model=None
        ).render_host
        is None
    )


async def test_a_finished_clip_that_cannot_be_collected_fails_after_bounded_attempts(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/content"):
            return httpx.Response(404)
        return fake.handler(request)

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    studio = Studio(_startup(tmp_path), tmp_path / "data", api)
    studio.runner.poll_seconds = 0.01
    # The take fails at once rather than after the retry window.
    studio.adapter.collect_window_seconds = 0
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "succeeded"):
                break
            await asyncio.sleep(0.01)
        else:
            raise AssertionError("uncollectable clip never became terminal")
        assert reply.payload["state"] == "failed"
        assert str(reply.payload["error"]).startswith(
            "the finished clip could not be collected: "
        )
    finally:
        await studio.stop()


def test_card_geometry_and_sizes_are_refused_when_they_cannot_describe_a_render() -> (
    None
):
    bad = dict(CATALOG[1])
    bad["video"] = {**CATALOG[1]["video"], "max_pixels": -1}
    with pytest.raises(ValidationError):
        VideoModel.model_validate(bad)
    upside_down = {**CATALOG[1]["video"], "min_seconds": 9, "max_seconds": 4}
    with pytest.raises(ValidationError):
        VideoModel.model_validate({**CATALOG[1], "video": upside_down})
    with pytest.raises(ValidationError):
        RenderRequest(prompt="p", size="00x32")
    # A tiny pixel budget still terminates at one canvas cell.
    tiny = VideoModel.model_validate(
        {**CATALOG[1], "video": {**CATALOG[1]["video"], "max_pixels": 1024}}
    )
    assert choose_canvas(RenderRequest(prompt="p", aspect_ratio="16:9"), tiny) == (
        32,
        32,
    )


def test_plan_digest_covers_every_reviewed_field() -> None:
    nodes, placed = _fleet()
    base = plan_render(
        RenderRequest(prompt="p"), _models(), nodes, placed, default_model=None
    )
    faster = VideoModel.model_validate(
        {**CATALOG[1], "video": {**CATALOG[1]["video"], "fps": 25}}
    )
    models = [faster if m.id == H3 else m for m in _models()]
    changed = plan_render(
        RenderRequest(prompt="p"), models, nodes, placed, default_model=None
    )
    assert changed.frames == base.frames and changed.fps != base.fps
    assert changed.plan_digest != base.plan_digest


def test_exact_ready_states_only() -> None:
    from foxlight_video_studio.skulk_api import is_busy, is_ready

    assert is_ready("RunnerReady") and is_ready({"RunnerReady": {}})
    assert not is_ready("RunnerNotReady") and not is_ready({"RunnerReady": {}, "x": 1})
    # Mid-render the model is still loaded: serving, and busy.
    assert is_ready("RunnerRunning") and is_busy({"RunnerRunning": {}})
    assert not is_busy("RunnerReady") and not is_ready("RunnerLoading")
    assert not is_ready(None) and not is_ready("RunnerFailed")


async def test_unusable_output_facts_keep_the_job_outstanding_and_leave_no_artifacts(
    tmp_path: Path,
) -> None:
    """Malformed completion facts are no evidence the job ended: nothing is
    fetched or published, the job stays owned until the runtime bound, and
    the bound's cancel (confirmed by the backend) is what ends it."""
    fake = FakeSkulk()

    def handler(request: httpx.Request) -> httpx.Response:
        response = fake.handler(request)
        if request.url.path.startswith(
            "/v1/videos/job-"
        ) and not request.url.path.endswith(("/content", "/cancel")):
            body = response.json()
            if body.get("status") == "completed":
                body["output"]["fps"] = 0
                return httpx.Response(200, json=body)
        return response

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    studio = Studio(_startup(tmp_path), tmp_path / "data", api)
    studio.runner.poll_seconds = 0.01
    studio.journal.bounds = studio.journal.bounds.model_copy(
        update={"max_runtime_seconds": 1}
    )
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            assert reply.payload["state"] not in ("failed", "succeeded")
            if reply.payload["state"] == "cancelled":
                break
            await asyncio.sleep(0.01)
        else:
            raise AssertionError("the bound never ended the outstanding job")
        assert fake.cancelled == ["job-1"]
        assert list((tmp_path / "data" / "renders").iterdir()) == []
    finally:
        await studio.stop()


def test_fleet_projection_reads_the_pinned_state_shape() -> None:
    """Tagged bodies, nodeToRunner ownership, readiness from the runners map."""
    import asyncio as aio

    fake = FakeSkulk()
    nodes, placed = aio.run(fake.api().fleet())
    assert [node.friendly_name for node in nodes] == ["render-host", "management"]
    # The instance id is the key the placement has in the fleet state.
    assert placed == [
        PlacedModel(
            model_id=H3, node_ids=["n-render"], ready=True, instance_id="inst-0"
        )
    ]
    loading = FakeSkulk()
    loading_state = _state()
    loading_state["runners"]["runner-0-n-render"] = {"RunnerLoading": {}}
    loading.handler = lambda request: (  # type: ignore[method-assign]
        httpx.Response(200, json=loading_state)
        if request.url.path == "/state"
        else FakeSkulk.handler(loading, request)
    )
    _, not_ready = aio.run(loading.api().fleet())
    assert not_ready[0].ready is False and not_ready[0].busy is False
    rendering = FakeSkulk()
    rendering_state = _state()
    rendering_state["runners"]["runner-0-n-render"] = {"RunnerRunning": {}}
    rendering.handler = lambda request: (  # type: ignore[method-assign]
        httpx.Response(200, json=rendering_state)
        if request.url.path == "/state"
        else FakeSkulk.handler(rendering, request)
    )
    _, mid_render = aio.run(rendering.api().fleet())
    assert mid_render[0].ready is True and mid_render[0].busy is True
    steward_state = _state()
    steward_state["instances"]["inst-0"]["MlxRingInstance"]["systemRole"] = "steward"
    stewarded = FakeSkulk()
    stewarded.handler = lambda request: (  # type: ignore[method-assign]
        httpx.Response(200, json=steward_state)
        if request.url.path == "/state"
        else FakeSkulk.handler(stewarded, request)
    )
    # A fabric-managed placement is kept and flagged: the refine model
    # choice takes it last, and a video card never carries a system role.
    assert aio.run(stewarded.api().fleet())[1] == [
        PlacedModel(
            model_id=H3,
            node_ids=["n-render"],
            ready=True,
            instance_id="inst-0",
            system_role="steward",
        )
    ]


def test_default_model_prefers_the_card_a_video_lane_holds_ready() -> None:
    nodes, _ = _fleet()
    placed = [PlacedModel(model_id=REF, node_ids=["n-render"], ready=True)]
    from foxlight_video_studio.planning import default_h3_model

    assert default_h3_model(_models(), nodes, placed) == REF
    assert default_h3_model(_models(), nodes, []) == H3


async def test_an_unknown_job_state_stays_outstanding_past_the_bound(
    tmp_path: Path,
) -> None:
    """A state the studio does not know never fails the row: it parks it."""
    from skulk_capability_nodes.operations import OVERDUE_ERROR

    fake = FakeSkulk()

    def handler(request: httpx.Request) -> httpx.Response:
        response = fake.handler(request)
        if request.url.path.startswith("/v1/videos/job-") and request.method == "GET":
            body = response.json()
            body["status"] = "paused"
            return httpx.Response(200, json=body)
        return response

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.runner.poll_seconds = 0.01
    studio.journal.bounds = studio.journal.bounds.model_copy(
        update={"max_runtime_seconds": 1}
    )
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        parked: dict[str, JsonValue] | None = None
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            assert reply.payload["state"] != "failed"
            if reply.payload["state"] == "interrupted":
                parked = reply.payload
                break
            await asyncio.sleep(0.01)
        assert parked is not None and parked["error"] == OVERDUE_ERROR
        assert parked["backend_reference"] == "job-1"
        assert fake.cancelled == ["job-1"]
    finally:
        await studio.stop()


async def test_an_api_outage_before_submission_is_a_definite_failure(
    tmp_path: Path,
) -> None:
    calls = {"n": 0}
    fake = FakeSkulk()

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/models":
            calls["n"] += 1
            if calls["n"] > 1:
                raise httpx.ConnectError("gone")
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.runner.poll_seconds = 0.01
    await studio.start()
    try:
        plan = await studio.invoke(_invoke(PLAN_ID, {"prompt": "a fox"}))
        assert plan.error is None
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "interrupted"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None
        assert final["state"] == "failed" and final["submission"] == "pending"
        assert fake.created == []
    finally:
        await studio.stop()


async def test_an_unreadable_card_is_skipped_and_named_not_an_uncertain_row(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    broken = [dict(entry) for entry in CATALOG]
    broken[1] = {**broken[1], "video": {**broken[1]["video"], "max_pixels": -1}}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/models":
            return httpx.Response(200, json={"object": "list", "data": broken})
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.runner.poll_seconds = 0.01
    await studio.start()
    try:
        report = ReadinessReport.model_validate_json(
            json.dumps((await studio.invoke(_invoke(READINESS_ID, {}))).payload)
        )
        # The report names the card this release cannot read and still lists
        # the others; none of them is placed, so nothing is ready.
        assert not report.ready and report.api_reachable
        assert report.unreadable_models == (H3,)
        assert H3 not in report.video_models and report.video_models
        with pytest.raises(PlanError, match="cannot read that card"):
            await studio.plan({"prompt": "a fox", "model": H3})
        # A card this read parsed is planned even when another read's report
        # still names it.
        nodes, placed = _fleet()
        plan = plan_render(
            RenderRequest(prompt="a fox", model=H3),
            _models(),
            nodes,
            placed,
            default_model=None,
            unreadable=(H3,),
        )
        assert plan.model == H3
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "interrupted"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "failed"
        assert final["submission"] == "pending" and fake.created == []
    finally:
        await studio.stop()


def test_extreme_card_geometry_fits_in_one_step() -> None:
    extreme = VideoModel.model_validate(
        {
            **CATALOG[1],
            "video": {
                **CATALOG[1]["video"],
                "default_short_edge": 16384,
                "canvas_multiple": 1,
                "max_pixels": 1,
            },
        }
    )
    assert choose_canvas(RenderRequest(prompt="p", aspect_ratio="16:9"), extreme) == (
        1,
        1,
    )
    wide = VideoModel.model_validate(
        {
            **CATALOG[1],
            "video": {
                **CATALOG[1]["video"],
                "default_short_edge": 4096,
                "max_pixels": 1032192,
            },
        }
    )
    width, height = choose_canvas(RenderRequest(prompt="p", aspect_ratio="21:9"), wide)
    assert width * height <= 1032192 and width % 32 == 0 and height % 32 == 0
    with pytest.raises(ValidationError):
        VideoModel.model_validate(
            {
                **CATALOG[1],
                "video": {**CATALOG[1]["video"], "default_short_edge": 10**9},
            }
        )


async def test_invalid_json_encoding_is_an_api_fault(tmp_path: Path) -> None:
    from foxlight_video_studio.skulk_api import ApiError

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, content=b"\xff\xfe{", headers={"content-type": "application/json"}
        )

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    with pytest.raises(ApiError, match="not JSON"):
        await api.video_models()
    await api.close()


async def test_readiness_requires_the_configured_default_in_the_catalog(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    startup = _startup(tmp_path)
    studio = Studio(
        startup.model_copy(
            update={
                "configuration": {
                    "skulk_api_url": "http://skulk.test",
                    "default_model": "gone/card",
                }
            }
        ),
        tmp_path / "data",
        fake.api(),
    )
    report = ReadinessReport.model_validate_json(
        json.dumps((await studio.invoke(_invoke(READINESS_ID, {}))).payload)
    )
    assert not report.ready and report.reasons == ("gone/card is not in the catalog",)
    await studio.stop()


def test_provider_projections_are_strict() -> None:
    from foxlight_video_studio.skulk_api import JobOutput

    with pytest.raises(ValidationError):
        VideoModel.model_validate(
            {**CATALOG[1], "video": {**CATALOG[1]["video"], "audio_output": "yes"}}
        )
    with pytest.raises(ValidationError):
        VideoModel.model_validate(
            {**CATALOG[1], "video": {**CATALOG[1]["video"], "min_seconds": "4"}}
        )
    # Numbers the API may spell as int or float are both accepted.
    JobOutput.model_validate(
        {
            "sha256": "a" * 64,
            "size_bytes": 1,
            "width": 1,
            "height": 1,
            "frame_count": 1,
            "fps": 24,
            "seconds": 4.5,
        }
    )


async def test_readiness_ignores_the_bare_comfy_tag_like_planning_does(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    state = _state()
    state["nodeResources"]["n-render"] = {"backends": ["comfy"]}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json=state)
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    report = ReadinessReport.model_validate_json(
        json.dumps((await studio.invoke(_invoke(READINESS_ID, {}))).payload)
    )
    assert not report.ready and report.lanes == ()
    plan = RenderPlan.model_validate_json(
        json.dumps((await studio.invoke(_invoke(PLAN_ID, {"prompt": "p"}))).payload)
    )
    assert plan.render_host is None
    await studio.stop()


async def test_a_read_only_renders_directory_fails_collection_after_a_bound(
    tmp_path: Path,
) -> None:
    import os
    import sys

    if sys.platform == "win32":
        pytest.skip("POSIX directory mode check")
    if os.geteuid() == 0:
        pytest.skip("root ignores directory permissions")
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    renders = tmp_path / "data" / "renders"
    renders.chmod(0o500)
    # The take fails at once rather than after the retry window.
    studio.adapter.collect_window_seconds = 0
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "a fox"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "succeeded"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "failed"
        assert str(final["error"]).startswith(
            "the finished clip could not be collected: "
        )
    finally:
        renders.chmod(0o700)
        await studio.stop()


async def test_readiness_reply_fits_the_wire_frame_on_a_large_fleet(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    state = _state()
    for index in range(40):
        node = f"n-{index}-" + "x" * 100
        state["nodeIdentities"][node] = {"friendlyName": "f" * 128}
        state["nodeResources"][node] = {
            "backends": ["comfy-cuda", "comfy", "a" * 64, "b" * 64]
        }
        for slot in range(20):
            model = f"MiniMax-H3-{index}-{slot}-" + "m" * 200
            state["instances"][f"i-{index}-{slot}"] = {
                "MlxRingInstance": {
                    "instanceId": f"i-{index}-{slot}",
                    "systemRole": None,
                    "shardAssignments": {
                        "modelId": model,
                        "nodeToRunner": {node: f"r-{index}-{slot}"},
                        "runnerToShard": {},
                    },
                }
            }
            state["runners"][f"r-{index}-{slot}"] = {"RunnerReady": {}}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json=state)
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    reply = await studio.invoke(_invoke(READINESS_ID, {}))
    assert reply.error is None and reply.payload is not None
    assert len(json.dumps(reply.payload).encode()) < 65536
    await studio.stop()


async def test_readiness_keeps_the_default_host_lane_within_the_lane_bound(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    state = _state()
    # Twenty idle video lanes come before the host holding the default card.
    state["nodeIdentities"] = {
        **{
            f"n-extra-{index}": {"friendlyName": f"extra-{index}"}
            for index in range(20)
        },
        **state["nodeIdentities"],
    }
    state["nodeResources"] = {
        **{f"n-extra-{index}": {"backends": ["comfy-cuda"]} for index in range(20)},
        **state["nodeResources"],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json=state)
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    reply = await studio.invoke(_invoke(READINESS_ID, {}))
    assert reply.error is None and reply.payload is not None
    report = ReadinessReport.model_validate_json(json.dumps(reply.payload))
    assert report.default_host == "render-host"
    assert len(report.lanes) == 16
    assert any(
        lane.node == "render-host" and H3 in lane.placed_models for lane in report.lanes
    )
    await studio.stop()


async def test_readiness_keeps_the_asked_card_within_a_lanes_placement_bound(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    state = _state()
    # The render host holds five more cards than a lane lists, all placed
    # before the one the page asks about.
    for index in range(6):
        state["instances"][f"inst-extra-{index}"] = {
            "MlxRingInstance": {
                "instanceId": f"inst-extra-{index}",
                "systemRole": None,
                "shardAssignments": {
                    "modelId": f"org/extra-card-{index}",
                    "nodeToRunner": {"n-render": f"runner-extra-{index}"},
                    "runnerToShard": {},
                },
            }
        }
        state["runners"][f"runner-extra-{index}"] = {"RunnerReady": {}}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json=state)
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    reply = await studio.invoke(_invoke(READINESS_ID, {"model": "org/extra-card-5"}))
    assert reply.error is None and reply.payload is not None
    report = ReadinessReport.model_validate_json(json.dumps(reply.payload))
    lane = next(lane for lane in report.lanes if lane.node == "render-host")
    assert len(lane.placed_models) == 4
    assert lane.placed_models[:2] == ("org/extra-card-5", H3)
    await studio.stop()


async def test_a_slow_api_fails_the_call_inside_the_owner_budget(
    tmp_path: Path,
) -> None:
    import time

    async def handler(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(5)
        return httpx.Response(200, json={"object": "list", "data": []})

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    message = _invoke(PLAN_ID, {"prompt": "p"}).model_copy(
        update={"remaining_seconds": 2.0}
    )
    started = time.monotonic()
    reply = await studio.invoke(message)
    assert reply.error == "timeout" and time.monotonic() - started < 4
    await studio.stop()


async def test_an_unusable_node_id_in_state_is_an_api_fault(tmp_path: Path) -> None:
    from foxlight_video_studio.skulk_api import UnusableReply

    state = _state()
    state["nodeIdentities"]["n" * 300] = {"friendlyName": "long"}

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=state)

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    with pytest.raises(UnusableReply):
        await api.fleet()
    await api.close()


async def test_a_subsecond_budget_times_out_inside_it(tmp_path: Path) -> None:
    import time

    async def handler(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(2)
        return httpx.Response(200, json={"object": "list", "data": []})

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    message = _invoke(PLAN_ID, {"prompt": "p"}).model_copy(
        update={"remaining_seconds": 0.3}
    )
    started = time.monotonic()
    reply = await studio.invoke(message)
    assert reply.error == "timeout" and time.monotonic() - started < 0.3
    await studio.stop()


async def test_a_failed_lookup_cancels_its_sibling(tmp_path: Path) -> None:
    from foxlight_video_studio.skulk_api import ApiError

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/models":
            return httpx.Response(500)
        await asyncio.sleep(5)
        return httpx.Response(200, json=_state())

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    before = len(asyncio.all_tasks())
    with pytest.raises(ApiError):
        await api.catalog_and_fleet()
    await asyncio.sleep(0)
    assert len(asyncio.all_tasks()) == before
    await api.close()


async def test_a_reference_asset_must_match_its_digest(tmp_path: Path) -> None:
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    assets = tmp_path / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    claimed = "c" * 64
    (assets / f"{claimed}.png").write_bytes(b"not the claimed bytes")
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "p",
                        "references": [
                            {"role": "first_frame", "asset_sha256": claimed}
                        ],
                    },
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "failed":
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert (
            final is not None
            and final["error"] == "a referenced asset no longer matches its digest"
        )
        assert fake.created == []
    finally:
        await studio.stop()


def test_cards_serving_no_supported_mode_are_not_video_cards_here() -> None:
    import asyncio as aio

    fake = FakeSkulk()
    odd = [dict(entry) for entry in CATALOG]
    odd[1] = {**odd[1], "video": {**odd[1]["video"], "modes": ["holo2va"]}}
    fake.handler = lambda request: (  # type: ignore[method-assign]
        httpx.Response(200, json={"object": "list", "data": odd})
        if request.url.path == "/v1/models"
        else FakeSkulk.handler(fake, request)
    )
    assert [m.id for m in aio.run(fake.api().video_models())] == [REF]


async def test_assets_are_uploaded_from_the_verified_handle_and_bounded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from foxlight_video_studio import render as render_module

    fake = FakeSkulk()
    uploads: list[bytes] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/videos" and request.method == "POST":
            uploads.append(request.content)
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.runner.poll_seconds = 0.01
    assets = tmp_path / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    content = b"\x89PNG frame bytes"
    digest = hashlib.sha256(content).hexdigest()
    (assets / f"{digest}.png").write_bytes(content)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "p",
                        "references": [{"role": "first_frame", "asset_sha256": digest}],
                    },
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        done: dict[str, JsonValue] | None = None
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                done = reply.payload
                break
            await asyncio.sleep(0.01)
        assert done is not None and done["state"] == "succeeded", done
        assert len(uploads) == 1 and content in uploads[0]
        # An asset above the bound is refused before anything is sent.
        monkeypatch.setattr(render_module, "MAX_ASSET_BYTES", 4)
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "big",
                        "references": [{"role": "first_frame", "asset_sha256": digest}],
                    },
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "failed":
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert (
            final is not None
            and final["error"] == "the referenced assets exceed the request bound"
        )
        assert final["submission"] == "pending" and len(uploads) == 1
    finally:
        await studio.stop()


async def test_an_unreadable_asset_is_a_definite_refusal(tmp_path: Path) -> None:
    import os
    import sys

    if sys.platform == "win32":
        pytest.skip("POSIX directory mode check")
    if os.geteuid() == 0:
        pytest.skip("root ignores file permissions")
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    assets = tmp_path / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    digest = "d" * 64
    locked = assets / f"{digest}.png"
    locked.write_bytes(b"x")
    locked.chmod(0)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "p",
                        "references": [{"role": "first_frame", "asset_sha256": digest}],
                    },
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "interrupted"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "failed"
        assert (
            final["error"] == "a referenced asset could not be read"
            and fake.created == []
        )
    finally:
        locked.chmod(0o600)
        await studio.stop()


async def test_references_are_capped_as_a_whole(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from foxlight_video_studio import render as render_module

    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    assets = tmp_path / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    content = b"12345678"
    digest = hashlib.sha256(content).hexdigest()
    (assets / f"{digest}.png").write_bytes(content)
    monkeypatch.setattr(render_module, "MAX_ASSET_BYTES", 12)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "p",
                        "references": [
                            {"role": "first_frame", "asset_sha256": digest},
                            {"role": "last_frame", "asset_sha256": digest},
                        ],
                    },
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "failed":
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert (
            final is not None
            and final["error"] == "the referenced assets exceed the request bound"
        )
        assert fake.created == []
    finally:
        await studio.stop()


async def test_intermittent_unusable_replies_do_not_add_up(tmp_path: Path) -> None:
    """Glitches separated by usable replies never reach the bound; the job finishes."""
    fake = FakeSkulk()
    fake.polls = -6  # more polls before completion
    polls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        response = fake.handler(request)
        if request.url.path.startswith("/v1/videos/job-") and request.method == "GET":
            polls["n"] += 1
            if polls["n"] % 2 == 1 and polls["n"] < 8:
                body = response.json()
                body["status"] = "glitch"
                return httpx.Response(200, json=body)
        return response

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.runner.poll_seconds = 0.01
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "p"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(1500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "succeeded", final
    finally:
        await studio.stop()


async def test_a_definite_api_rejection_is_not_an_uncertain_submission(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/videos" and request.method == "POST":
            return httpx.Response(422, json={"detail": "seconds out of range"})
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.runner.poll_seconds = 0.01
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "p"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "interrupted"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "failed"
        assert final["submission"] == "pending" and "refused" in str(final["error"])
    finally:
        await studio.stop()


def test_a_symlinked_renders_directory_is_refused(tmp_path: Path) -> None:
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir(mode=0o700)
    data = tmp_path / "data"
    data.mkdir(mode=0o700)
    (data / "renders").symlink_to(elsewhere)
    with pytest.raises(ValueError, match="owner-only"):
        Studio(_startup(tmp_path), data, FakeSkulk().api())


async def test_the_manifest_call_budget_caps_a_generous_invocation(
    tmp_path: Path,
) -> None:
    import time

    async def handler(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(30)
        return httpx.Response(200, json={"object": "list", "data": []})

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    # The manifest bounds a call at 20 s; a 30 s invocation budget must not extend it.
    studio.manifest = studio.manifest.model_copy(
        update={
            "bounds": studio.manifest.bounds.model_copy(update={"call_seconds": 1.0})
        }
    )
    message = _invoke(PLAN_ID, {"prompt": "p"}).model_copy(
        update={"remaining_seconds": 30.0}
    )
    started = time.monotonic()
    reply = await studio.invoke(message)
    assert reply.error == "timeout" and time.monotonic() - started < 2
    await studio.stop()


async def test_a_planted_partial_link_cannot_redirect_a_download(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    outside = tmp_path / "outside.bin"
    outside.write_bytes(b"precious")
    (tmp_path / "data" / "renders" / "job-1.mp4.part").symlink_to(outside)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "p"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "succeeded"
        assert outside.read_bytes() == b"precious"
        assert (tmp_path / "data" / "renders" / "job-1.mp4").read_bytes() == fake.clip
    finally:
        await studio.stop()


async def test_a_reply_is_measured_as_the_wire_encodes_it(tmp_path: Path) -> None:
    """Non-ASCII names expand under the wire's ASCII escaping; the guard sees that."""
    fake = FakeSkulk()
    state = _state()
    for index in range(16):
        node = f"n-{index}"
        state["nodeIdentities"][node] = {"friendlyName": "\U0001d518" * 32}
        state["nodeResources"][node] = {"backends": ["comfy-cuda"]}
        for slot in range(4):
            model = f"MiniMax-H3-{index}-{slot}-" + "\U0001d518" * 60
            state["instances"][f"i-{index}-{slot}"] = {
                "MlxRingInstance": {
                    "instanceId": f"i-{index}-{slot}",
                    "systemRole": None,
                    "shardAssignments": {
                        "modelId": model,
                        "nodeToRunner": {node: f"r-{index}-{slot}"},
                        "runnerToShard": {},
                    },
                }
            }
            state["runners"][f"r-{index}-{slot}"] = {"RunnerReady": {}}
    catalog = list(CATALOG) + [
        {**CATALOG[1], "id": f"MiniMax-H3-{index}-" + "\U0001d518" * 60}
        for index in range(30)
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json=state)
        if request.url.path == "/v1/models":
            return httpx.Response(200, json={"object": "list", "data": catalog})
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    from skulk_capability_nodes.contracts import MAX_FRAME_BYTES, canonical

    reply = await studio.invoke(_invoke(READINESS_ID, {}))
    assert len(canonical(reply)) <= MAX_FRAME_BYTES
    await studio.stop()


def test_a_fitted_canvas_that_changes_the_ratio_is_said_so() -> None:
    nodes, placed = _fleet()
    tight = VideoModel.model_validate(
        {**CATALOG[1], "video": {**CATALOG[1]["video"], "max_pixels": 768 * 768}}
    )
    models = [tight if m.id == H3 else m for m in _models()]
    plan = plan_render(
        RenderRequest(prompt="p", aspect_ratio="16:9"),
        models,
        nodes,
        placed,
        default_model=None,
    )
    assert (plan.width, plan.height) == (768, 768)
    assert any(
        "fitted to the card's pixel budget" in warning for warning in plan.warnings
    )
    fine = plan_render(
        RenderRequest(prompt="p", aspect_ratio="16:9"),
        _models(),
        nodes,
        placed,
        default_model=None,
    )
    assert (fine.width, fine.height) == (1344, 768) and fine.warnings == ()


async def test_a_submit_timeout_before_sending_is_a_definite_refusal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    assets = tmp_path / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    content = b"frame"
    digest = hashlib.sha256(content).hexdigest()
    (assets / f"{digest}.png").write_bytes(content)

    async def slow_open(sha256: str, allowance: int) -> tuple[str, bytes]:
        await asyncio.sleep(5)
        raise AssertionError("unreachable")

    monkeypatch.setattr(studio.adapter, "_snapshot_asset", slow_open)
    studio.adapter.pre_send_seconds = 0.2
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "p",
                        "references": [{"role": "first_frame", "asset_sha256": digest}],
                    },
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "interrupted"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "failed"
        assert final["submission"] == "pending" and fake.created == []
        assert final["error"] == "submission timed out before anything was sent"
    finally:
        await studio.stop()


async def test_a_symlinked_asset_entry_is_refused(tmp_path: Path) -> None:
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    assets = tmp_path / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    outside = tmp_path / "outside.png"
    content = b"outside bytes"
    outside.write_bytes(content)
    digest = hashlib.sha256(content).hexdigest()
    (assets / f"{digest}.png").symlink_to(outside)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "p",
                        "references": [{"role": "first_frame", "asset_sha256": digest}],
                    },
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "failed":
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert (
            final is not None
            and final["error"] == "a referenced asset could not be read"
        )
        assert fake.created == []
    finally:
        await studio.stop()


def test_the_asset_reader_stops_before_allocating_past_the_allowance(
    tmp_path: Path,
) -> None:
    from foxlight_video_studio.render import AssetTooLarge, read_asset

    content = b"x" * 1000
    digest = hashlib.sha256(content).hexdigest()
    (tmp_path / f"{digest}.bin").write_bytes(content)
    with pytest.raises(AssetTooLarge):
        read_asset(tmp_path, digest, 999)
    name, found, data = read_asset(tmp_path, digest, 1000)
    assert (name, found, data) == (f"{digest}.bin", digest, content)
    with pytest.raises(FileNotFoundError):
        read_asset(tmp_path, "0" * 64, 1000)


async def test_deeply_nested_json_is_an_api_fault(tmp_path: Path) -> None:
    from foxlight_video_studio.skulk_api import ApiError

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            content=b"[" * 200000 + b"]" * 200000,
            headers={"content-type": "application/json"},
        )

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    with pytest.raises(ApiError, match="not JSON"):
        await api.video_models()
    await api.close()


async def test_shutdown_during_pre_send_work_stops_the_worker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The runner's own cancellation is not mistaken for a pre-send deadline."""
    import time

    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    assets = tmp_path / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    content = b"frame"
    digest = hashlib.sha256(content).hexdigest()
    (assets / f"{digest}.png").write_bytes(content)
    entered = asyncio.Event()

    async def slow_open(sha256: str, allowance: int) -> tuple[str, bytes]:
        entered.set()
        await asyncio.sleep(30)
        raise AssertionError("unreachable")

    monkeypatch.setattr(studio.adapter, "_snapshot_asset", slow_open)
    await studio.start()
    started = await studio.invoke(
        _invoke(
            RENDER_ID,
            {
                "op": "start",
                "input": {
                    "prompt": "p",
                    "references": [{"role": "first_frame", "asset_sha256": digest}],
                },
            },
        )
    )
    assert started.payload is not None
    await asyncio.wait_for(entered.wait(), 5)
    began = time.monotonic()
    await studio.stop()
    assert time.monotonic() - began < 5
    assert fake.created == []


async def test_one_deadline_covers_the_whole_pre_send_phase(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Several slow steps that each fit the deadline still fall under one clock."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    assets = tmp_path / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    content = b"frame"
    digest = hashlib.sha256(content).hexdigest()
    (assets / f"{digest}.png").write_bytes(content)

    async def slowish(sha256: str, allowance: int) -> tuple[str, bytes]:
        await asyncio.sleep(0.15)
        return "x.png", content

    monkeypatch.setattr(studio.adapter, "_snapshot_asset", slowish)
    studio.adapter.pre_send_seconds = 0.25
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {
                    "op": "start",
                    "input": {
                        "prompt": "p",
                        "references": [
                            {"role": "first_frame", "asset_sha256": digest},
                            {"role": "last_frame", "asset_sha256": digest},
                        ],
                    },
                },
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "interrupted", "succeeded"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "failed"
        assert final["error"] == "submission timed out before anything was sent"
        assert fake.created == []
    finally:
        await studio.stop()


async def test_a_stalled_write_does_not_block_cancellation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import time

    from foxlight_video_studio import skulk_api as api_module

    class Stalled:
        def write(self, chunk: bytes) -> int:
            time.sleep(1.5)
            return len(chunk)

        def close(self) -> None:
            pass

    def stalled(path: Path) -> Stalled:
        return Stalled()

    monkeypatch.setattr(api_module, "_create_private", stalled)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"x" * 10)

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    began = time.monotonic()
    with pytest.raises(TimeoutError):
        await asyncio.wait_for(
            api.download("job-1", "video", tmp_path / "clip.mp4"), 0.3
        )
    assert time.monotonic() - began < 1.0
    await api.close()


async def test_an_abandoned_partial_download_is_removed_once_its_write_ends(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import time

    from foxlight_video_studio import skulk_api as api_module

    real_create = api_module._create_private  # pyright: ignore[reportPrivateUsage]

    class Slow:
        def __init__(self, inner: Any) -> None:
            self.inner = inner

        def write(self, chunk: bytes) -> int:
            time.sleep(0.8)
            return self.inner.write(chunk)

        def close(self) -> None:
            self.inner.close()

    def slow_create(path: Path) -> Slow:
        return Slow(real_create(path))

    monkeypatch.setattr(api_module, "_create_private", slow_create)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"x" * 10)

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    renders = tmp_path / "renders"
    renders.mkdir(mode=0o700)
    with pytest.raises(TimeoutError):
        await asyncio.wait_for(
            api.download("job-1", "video", renders / "job-1.mp4"), 0.2
        )
    await asyncio.sleep(1.5)  # the detached write and its cleanup finish
    assert list(renders.iterdir()) == []
    await api.close()


async def test_a_download_is_verified_before_it_is_published(tmp_path: Path) -> None:
    from foxlight_video_studio.skulk_api import ApiError

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"not the expected bytes")

    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(
            transport=httpx.MockTransport(handler), base_url="http://skulk.test"
        ),
    )
    renders = tmp_path / "renders"
    renders.mkdir(mode=0o700)
    with pytest.raises(ApiError, match="does not match"):
        await api.download(
            "job-1", "video", renders / "job-1.mp4", expected_sha256="a" * 64
        )
    assert list(renders.iterdir()) == []
    await api.close()


async def test_a_linked_final_render_path_is_refused(tmp_path: Path) -> None:
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    renders = tmp_path / "data" / "renders"
    victim = renders / "other.mp4"
    victim.write_bytes(b"someone else's clip")
    (renders / "job-1.mp4").symlink_to(victim)
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "p"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("failed", "succeeded"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "failed"
        assert victim.read_bytes() == b"someone else's clip"
    finally:
        await studio.stop()


def test_a_fifo_asset_entry_is_rejected_without_blocking(tmp_path: Path) -> None:
    import os
    import sys
    import time

    from foxlight_video_studio.render import read_asset

    if sys.platform == "win32":
        pytest.skip("POSIX FIFO check")
    digest = "e" * 64
    os.mkfifo(tmp_path / f"{digest}.png")
    began = time.monotonic()
    with pytest.raises(OSError):
        read_asset(tmp_path, digest, 1024)
    assert time.monotonic() - began < 1.0


def test_the_plan_carries_the_effective_adapter_strength() -> None:
    nodes, placed = _fleet()
    default = plan_render(
        RenderRequest(prompt="p"), _models(), nodes, placed, default_model=None
    )
    assert default.adapter_strength == 1.0
    explicit = plan_render(
        RenderRequest(prompt="p", lora_strength=0.5),
        _models(),
        nodes,
        placed,
        default_model=None,
    )
    assert (
        explicit.adapter_strength == 0.5 and explicit.plan_digest != default.plan_digest
    )
    changed = VideoModel.model_validate(
        {
            **CATALOG[1],
            "video": {
                **CATALOG[1]["video"],
                "adapters": [
                    {
                        "name": "turbo_fl2v_4step_768p",
                        "modes": ["t2va", "fl2va"],
                        "steps": 4,
                        "strength": 0.8,
                    }
                ],
            },
        }
    )
    models = [changed if m.id == H3 else m for m in _models()]
    shifted = plan_render(
        RenderRequest(prompt="p"), models, nodes, placed, default_model=None
    )
    assert (
        shifted.adapter_strength == 0.8 and shifted.plan_digest != default.plan_digest
    )


def test_a_symlinked_log_directory_is_refused(tmp_path: Path) -> None:
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir(mode=0o700)
    data = tmp_path / "data"
    data.mkdir(mode=0o700)
    (data / "logs").symlink_to(elsewhere)
    with pytest.raises(ValueError, match="owner-only"):
        Studio(_startup(tmp_path), data, FakeSkulk().api())


async def test_a_thumbnail_without_a_declared_digest_is_not_kept(
    tmp_path: Path,
) -> None:
    fake = FakeSkulk()

    def handler(request: httpx.Request) -> httpx.Response:
        response = fake.handler(request)
        if (
            request.url.path.startswith("/v1/videos/job-")
            and request.method == "GET"
            and not request.url.path.endswith("/content")
        ):
            body = response.json()
            if body.get("status") == "completed":
                body["output"].pop("thumbnail_sha256", None)
                return httpx.Response(200, json=body)
        return response

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.runner.poll_seconds = 0.01
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "p"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        final: dict[str, JsonValue] | None = None
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                final = reply.payload
                break
            await asyncio.sleep(0.01)
        assert final is not None and final["state"] == "succeeded", final
        result = RenderResult.model_validate(final["result"])
        assert result.thumbnail_path is None
    finally:
        await studio.stop()


async def test_an_unusable_poll_reply_keeps_the_job_outstanding(tmp_path: Path) -> None:
    """A reply that cannot describe the job is no evidence it ended."""
    from skulk_capability_nodes.operations import OVERDUE_ERROR

    fake = FakeSkulk()

    def handler(request: httpx.Request) -> httpx.Response:
        response = fake.handler(request)
        if (
            request.url.path.startswith("/v1/videos/job-")
            and request.method == "GET"
            and not request.url.path.endswith("/content")
        ):
            return httpx.Response(200, json={"id": "other-job", "status": "queued"})
        return response

    studio = Studio(
        _startup(tmp_path),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.runner.poll_seconds = 0.01
    studio.journal.bounds = studio.journal.bounds.model_copy(
        update={"max_runtime_seconds": 1}
    )
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": {"prompt": "p"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        parked: dict[str, JsonValue] | None = None
        for _ in range(800):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            assert reply.payload["state"] != "failed"
            if reply.payload["state"] == "interrupted":
                parked = reply.payload
                break
            await asyncio.sleep(0.01)
        assert parked is not None and parked["error"] == OVERDUE_ERROR
        assert parked["backend_reference"] == "job-1"
    finally:
        await studio.stop()


# --- M5 deliverable 2: prompt refinement and the asset library ---------------

CHAT = "mlx-community/chat-4bit"
STEWARD_MODEL = "mlx-community/steward-brain"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x01" * 64
MP4 = b"\x00\x00\x00\x18ftypisom" + b"\x02" * 64
WAV = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x03" * 64
BASE_REPLY = (
    "integrated_multimodal_description: [Shot 1] Live-action, cinematic, a fox "
    "crosses fresh snow. The camera pushes in with small amplitude at slow speed.\n\n"
    "overall_soundscape: Wind moves through bare trees while paws crunch snow.\n\n"
    "non_diegetic_music: N/A"
)


def _catalog_with_chat(*, steward: bool = False) -> list[dict[str, Any]]:
    entries = [dict(entry) for entry in CATALOG]
    entries.append({"id": CHAT, "tasks": ["TextGeneration"], "video": None})
    entries.append({"id": "mlx-community/tts", "tasks": ["TextToSpeech"]})
    if steward:
        entries.insert(0, {"id": STEWARD_MODEL, "tasks": ["TextGeneration"]})
    return entries


def _state_with_chat(
    *, chat_ready: bool = True, steward: bool = False, context: int | None = None
) -> dict[str, Any]:
    state = _state()
    state["instances"]["inst-chat"] = {
        "MlxRingInstance": {
            "instanceId": "inst-chat",
            "systemRole": None,
            "contextTokenLimit": context,
            "shardAssignments": {
                "modelId": CHAT,
                "nodeToRunner": {"n-mgmt": "runner-chat"},
                "runnerToShard": {},
            },
        }
    }
    state["runners"]["runner-chat"] = (
        {"RunnerReady": {}} if chat_ready else {"RunnerLoading": {}}
    )
    if steward:
        state["instances"]["inst-steward"] = {
            "MlxRingInstance": {
                "instanceId": "inst-steward",
                "systemRole": "steward",
                "shardAssignments": {
                    "modelId": STEWARD_MODEL,
                    "nodeToRunner": {"n-mgmt": "runner-steward"},
                    "runnerToShard": {},
                },
            }
        }
        state["runners"]["runner-steward"] = {"RunnerReady": {}}
    return state


class FakeChat(FakeSkulk):
    """The video fake plus a placed chat card and a chat completions route."""

    def __init__(
        self,
        *,
        reply: str = BASE_REPLY,
        status: int = 200,
        chat_ready: bool = True,
        steward: bool = False,
        body: dict[str, Any] | None = None,
        context: int | None = None,
    ) -> None:
        super().__init__()
        self.reply = reply
        self.status = status
        self.chat_ready = chat_ready
        self.steward = steward
        self.body = body
        self.context = context
        self.chat_requests: list[dict[str, Any]] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/v1/models":
            return httpx.Response(
                200,
                json={
                    "object": "list",
                    "data": _catalog_with_chat(steward=self.steward),
                },
            )
        if path == "/state":
            return httpx.Response(
                200,
                json=_state_with_chat(
                    chat_ready=self.chat_ready,
                    steward=self.steward,
                    context=self.context,
                ),
            )
        if path == "/v1/chat/completions":
            self.chat_requests.append(json.loads(request.content))
            if self.status != 200:
                return httpx.Response(self.status, json={"error": "no"})
            if self.body is not None:
                return httpx.Response(200, json=self.body)
            return httpx.Response(
                200,
                json={
                    "id": "chatcmpl-1",
                    "object": "chat.completion",
                    "choices": [
                        {
                            "index": 0,
                            "message": {"role": "assistant", "content": self.reply},
                            "finish_reason": "stop",
                        }
                    ],
                    "usage": {"prompt_tokens": 9000, "completion_tokens": 120},
                },
            )
        return super().handler(request)


def _add_asset(root: Path, content: bytes, extension: str) -> str:
    assets = root / "data" / "assets"
    assets.mkdir(mode=0o700, parents=True, exist_ok=True)
    digest = hashlib.sha256(content).hexdigest()
    (assets / f"{digest}.{extension}").write_bytes(content)
    return digest


async def _run_refine(
    studio: Studio, payload: dict[str, JsonValue], *, want: tuple[str, ...]
) -> dict[str, JsonValue]:
    started = await studio.invoke(_invoke(REFINE_ID, {"op": "start", "input": payload}))
    assert started.error is None and started.payload is not None, started
    operation_id = str(started.payload["operation_id"])
    for _ in range(800):
        reply = await studio.invoke(
            _invoke(REFINE_ID, {"op": "status", "operation_id": operation_id})
        )
        assert reply.payload is not None
        if reply.payload["state"] in want:
            return reply.payload
        assert reply.payload["state"] not in ("succeeded", "failed", "cancelled"), (
            reply.payload
        )
        await asyncio.sleep(0.01)
    raise AssertionError("the refinement never reached a wanted state")


def test_guides_are_the_pinned_upstream_text() -> None:
    """The embedded guides hash to the digests recorded from the Hub revision."""
    from foxlight_video_studio import guides

    assert hashlib.sha256(guides.BASE_GUIDE.encode()).hexdigest() == (
        guides.BASE_GUIDE_SHA256
    )
    assert hashlib.sha256(guides.REFERENCE_GUIDE.encode()).hexdigest() == (
        guides.REFERENCE_GUIDE_SHA256
    )
    assert guides.BASE_GUIDE.startswith("# Video Prompt Writing Guide")
    assert guides.REFERENCE_GUIDE.startswith("# Full-Reference Mode Rewrite")
    assert guides.guide_text("base") == guides.BASE_GUIDE
    assert guides.guide_sha256("reference") == guides.REFERENCE_GUIDE_SHA256
    notice = Path(__file__).parents[1] / "NOTICE"
    assert guides.NOTICE in notice.read_text() and "MiniMax H3" in guides.NOTICE


def test_sniff_names_the_media_kinds() -> None:
    from foxlight_video_studio.assets import sniff
    from foxlight_video_studio.media import KINDS

    assert sniff(PNG) == "png" and sniff(JPEG) == "jpg" and sniff(MP4) == "mp4"
    assert sniff(WAV) == "wav" and sniff(b"RIFF\x00\x00\x00\x00WEBPVP8 ") == "webp"
    assert sniff(b"ID3\x03") == "mp3" and sniff(b"fLaC\x00") == "flac"
    assert sniff(b"OggS\x00") == "ogg" and sniff(b"\xff\xfb\x90") == "mp3"
    assert sniff(b"hello world" * 2) is None and sniff(b"") is None
    assert {KINDS[ext][0] for ext in ("png", "mp4", "wav")} == {
        "image",
        "video",
        "audio",
    }


def test_library_imports_lists_labels_and_removes(tmp_path: Path) -> None:
    """One host file becomes one content-addressed entry; twice is once."""
    from foxlight_video_studio.assets import AssetLibrary, AssetRefused

    library = AssetLibrary(tmp_path / "assets")
    source = tmp_path / "frame.png"
    source.write_bytes(PNG)
    digest = library.import_file(str(source))
    assert digest == hashlib.sha256(PNG).hexdigest()
    assert (tmp_path / "assets" / f"{digest}.png").read_bytes() == PNG
    assert library.import_file(str(source)) == digest
    clip = tmp_path / "clip.bin"
    clip.write_bytes(MP4)
    clip_digest = library.import_file(str(clip))
    report = library.report()
    assert report.count == 2 and not report.truncated
    assert {a.sha256 for a in report.assets} == {digest, clip_digest}
    assert {a.kind for a in report.assets} == {"image", "video"}
    assert all(a.label is None for a in report.assets)
    library.label(digest, "  fox keyframe  ")
    assert library.report().assets and any(
        a.label == "fox keyframe" for a in library.report().assets
    )
    library.label(digest, "")
    assert all(a.label is None for a in library.report().assets)
    assert library.kinds_of([digest, clip_digest, "0" * 64]) == {
        digest: "image",
        clip_digest: "video",
    }
    library.remove(clip_digest)
    assert library.report().count == 1
    with pytest.raises(AssetRefused):
        library.remove(clip_digest)
    with pytest.raises(AssetRefused):
        library.label("1" * 64, "x")
    assert not [p for p in (tmp_path / "assets").iterdir() if p.name.startswith(".")]


def test_library_refuses_what_it_cannot_trust(tmp_path: Path, monkeypatch: Any) -> None:
    """Links, non-media, relative paths, oversize files, directories: refused, clean."""
    from foxlight_video_studio import assets as module
    from foxlight_video_studio.assets import AssetLibrary, AssetRefused

    library = AssetLibrary(tmp_path / "assets")
    text = tmp_path / "notes.txt"
    text.write_bytes(b"just some text, not media at all")
    with pytest.raises(AssetRefused):
        library.import_file(str(text))
    link = tmp_path / "link.png"
    real = tmp_path / "real.png"
    real.write_bytes(PNG)
    link.symlink_to(real)
    with pytest.raises(OSError):
        library.import_file(str(link))
    with pytest.raises(AssetRefused):
        library.import_file("relative/frame.png")
    with pytest.raises((OSError, AssetRefused)):
        library.import_file(str(tmp_path))
    monkeypatch.setattr(module, "MAX_ASSET_BYTES", 16)
    with pytest.raises(AssetRefused):
        library.import_file(str(real))
    assert library.report().count == 0
    assert not [p for p in (tmp_path / "assets").iterdir() if p.name.startswith(".")]
    # A corrupt or oversized labels file reads as no labels, never as a fault.
    (tmp_path / "assets" / "labels.json").write_text("{not json")
    assert library.report().count == 0
    monkeypatch.setattr(module, "MAX_ASSET_BYTES", 1 << 20)
    digest = library.import_file(str(real))
    (tmp_path / "assets" / "labels.json").write_text(
        json.dumps({digest: "kept", "zz": "dropped", digest[:10]: "dropped"})
    )
    assert [a.label for a in library.report().assets] == ["kept"]


def test_labels_follow_the_guides(tmp_path: Path) -> None:
    from foxlight_video_studio.contracts import RefineRequest
    from foxlight_video_studio.refine import (
        RefineRefused,
        assign_labels,
        guide_for,
    )

    first, last, ref_image, ref_video, ref_audio = (
        "1" * 64,
        "2" * 64,
        "3" * 64,
        "4" * 64,
        "5" * 64,
    )
    request = RefineRequest.model_validate_json(
        json.dumps(
            {
                "prompt": "p",
                "references": [
                    {"role": "reference", "asset_sha256": ref_video},
                    {"role": "last_frame", "asset_sha256": last},
                    {"role": "reference", "asset_sha256": ref_audio},
                    {"role": "first_frame", "asset_sha256": first},
                    {"role": "reference", "asset_sha256": ref_image},
                ],
            }
        )
    )
    kinds = {
        first: "image",
        last: "image",
        ref_image: "image",
        ref_video: "video",
        ref_audio: "audio",
    }
    labels = assign_labels(request, kinds)  # type: ignore[arg-type]
    assert [(item.label, item.role) for item in labels] == [
        ("Picture 1", "first_frame"),
        ("Picture 2", "last_frame"),
        ("Video 1", "reference"),
        ("Audio 1", "reference"),
        ("Picture 3", "reference"),
    ]
    with pytest.raises(RefineRefused):
        assign_labels(request, {**kinds, first: "video"})  # type: ignore[dict-item]
    with pytest.raises(RefineRefused):
        assign_labels(request, {k: v for k, v in kinds.items() if k != ref_audio})  # type: ignore[arg-type]
    assert guide_for("ref2va") == "reference" and guide_for("fl2va") == "base"
    assert guide_for("t2va") == "base"


def test_messages_carry_the_guide_and_the_facts() -> None:
    from foxlight_video_studio import guides
    from foxlight_video_studio.contracts import (
        ReferenceLabel,
        RefineRequest,
    )
    from foxlight_video_studio.refine import build_messages

    request = RefineRequest(prompt="  a fox crossing snow  ", seconds=6)
    labels = [
        ReferenceLabel(
            asset_sha256="1" * 64, role="first_frame", kind="image", label="Picture 1"
        ),
        ReferenceLabel(
            asset_sha256="2" * 64, role="last_frame", kind="image", label="Picture 2"
        ),
    ]
    messages = build_messages(request, "fl2va", "base", labels)
    assert [m["role"] for m in messages] == ["system", "user"]
    assert guides.BASE_GUIDE in messages[0]["content"]
    assert guides.REFERENCE_GUIDE not in messages[0]["content"]
    user = messages[1]["content"]
    assert "Task type: FL2VA." in user and "6.00 seconds" in user
    assert "<Picture 1>" in user and "<Picture 2>" in user
    assert "FL2VA alignment instruction" in user
    assert (
        "Begin the reply with the line starting `How the reference pictures align "
        "with the target video`" in user
    )
    assert user.endswith("User intent:\na fox crossing snow")
    reference = build_messages(request, "ref2va", "reference", [])
    assert guides.REFERENCE_GUIDE in reference[0]["content"]
    assert "starting `subject_definitions:`" in reference[1]["content"]
    assert guides.BASE_GUIDE in reference[0]["content"]
    assert "No reference assets are attached." in reference[1]["content"]
    only_first = build_messages(request, "fl2va", "base", labels[:1])
    assert "I2VA first-frame instruction" in only_first[1]["content"]
    assert (
        "starting `For the target video, at 0.00 seconds into the target video`"
        in only_first[1]["content"]
    )
    only_last = build_messages(request, "fl2va", "base", labels[1:])
    assert "L2VA last-frame instruction" in only_last[1]["content"]
    assert "starting `How the reference pictures align" in only_last[1]["content"]
    open_ended = build_messages(RefineRequest(prompt="p"), "t2va", "base", [])
    assert "not fixed" in open_ended[1]["content"]
    assert "starting `integrated_multimodal_description:`" in open_ended[1]["content"]


def test_replies_are_cleaned_bounded_and_checked() -> None:
    from foxlight_video_studio.contracts import MAX_REFINED_CHARS
    from foxlight_video_studio.refine import ReplyUnusable, parse_reply

    prompt, warnings = parse_reply(
        "<think>let me think</think>```text\n" + BASE_REPLY + "\n```", "base"
    )
    assert prompt == BASE_REPLY and warnings == []
    prompt, warnings = parse_reply("just a sentence", "base")
    assert prompt == "just a sentence" and len(warnings) == 1
    assert "integrated_multimodal_description:" in warnings[0]
    _prompt, warnings = parse_reply(BASE_REPLY, "reference")
    assert any("subject_definitions:" in w for w in warnings)
    long_prompt, warnings = parse_reply("x" * (MAX_REFINED_CHARS + 5), "base")
    assert len(long_prompt) == MAX_REFINED_CHARS and any("cut" in w for w in warnings)
    with pytest.raises(ReplyUnusable):
        parse_reply("<think>only thoughts</think>", "base")
    with pytest.raises(ReplyUnusable):
        parse_reply("   ", "base")


def test_chat_model_choice_prefers_ready_ordinary_placements() -> None:
    from foxlight_video_studio.refine import (
        RefineRefused,
        choose_chat_model,
    )
    from foxlight_video_studio.skulk_api import ChatModel

    models = [
        ChatModel(id="steward-brain", tasks=["TextGeneration"]),
        ChatModel(id="idle", tasks=["TextGeneration"]),
        ChatModel(id="chat", tasks=["TextGeneration"]),
    ]
    placed = [
        PlacedModel(
            model_id="steward-brain", node_ids=["n"], ready=True, system_role="steward"
        ),
        PlacedModel(model_id="chat", node_ids=["n"], ready=True),
        PlacedModel(model_id="loading", node_ids=["n"], ready=False),
    ]
    assert choose_chat_model(None, models, placed) == "chat"
    assert choose_chat_model(None, models, placed[:1]) == "steward-brain"
    assert choose_chat_model("steward-brain", models, placed) == "steward-brain"
    with pytest.raises(RefineRefused):
        choose_chat_model(None, models, placed[2:])
    with pytest.raises(RefineRefused):
        choose_chat_model("idle", models, placed)
    with pytest.raises(RefineRefused):
        choose_chat_model("unknown", models, placed)


async def test_chat_catalog_and_completion_are_typed_and_bounded(
    tmp_path: Path,
) -> None:
    fake = FakeChat(steward=True)
    api = fake.api()
    try:
        models, _nodes, placed = await api.chat_models_and_fleet()
        assert [m.id for m in models] == [STEWARD_MODEL, CHAT]
        assert {p.model_id: p.system_role for p in placed} == {
            H3: None,
            CHAT: None,
            STEWARD_MODEL: "steward",
        }
        reply = await api.chat_completion(
            CHAT,
            [{"role": "user", "content": "hi"}],
            max_tokens=10,
            temperature=0.1,
            timeout_seconds=5,
        )
        assert reply.content == BASE_REPLY
        assert (reply.input_tokens, reply.output_tokens) == (9000, 120)
        sent = fake.chat_requests[-1]
        assert sent["model"] == CHAT and sent["stream"] is False
        assert sent["max_tokens"] == 10
    finally:
        await api.close()
    for status, error in ((400, SubmissionRejected), (503, ApiError), (429, ApiError)):
        api = FakeChat(status=status).api()
        try:
            with pytest.raises(error):
                await api.chat_completion(
                    CHAT, [], max_tokens=1, temperature=0.0, timeout_seconds=5
                )
        finally:
            await api.close()
    bodies: list[Any] = [
        {"choices": []},
        {"choices": [{"message": {"content": "  "}}]},
        [1],
    ]
    for body in bodies:
        api = FakeChat(body=body).api()
        try:
            with pytest.raises(UnusableReply):
                await api.chat_completion(
                    CHAT, [], max_tokens=1, temperature=0.0, timeout_seconds=5
                )
        finally:
            await api.close()


async def test_refine_runs_as_a_durable_operation(tmp_path: Path) -> None:
    """Start, plan, status through the child; the result names guide, model, labels."""
    from foxlight_video_studio import guides

    fake = FakeChat()
    studio = _studio(tmp_path, fake)
    studio.refine_runner.poll_seconds = 0.01
    first = _add_asset(tmp_path, PNG, "png")
    await studio.start()
    try:
        payload: dict[str, JsonValue] = {
            "prompt": "a fox crossing snow",
            "seconds": 6,
            "references": [{"role": "first_frame", "asset_sha256": first}],
        }
        planned = await studio.invoke(
            _invoke(REFINE_ID, {"op": "plan", "input": payload})
        )
        assert planned.error is None and planned.payload is not None
        assert len(str(planned.payload["plan_digest"])) == 64
        assert CHAT in str(planned.payload["summary"])
        final = await _run_refine(studio, payload, want=("succeeded",))
        result = final["result"]
        assert isinstance(result, dict)
        assert result["prompt"] == BASE_REPLY and result["model"] == CHAT
        assert result["guide"] == "base" and result["mode"] == "fl2va"
        assert result["guide_sha256"] == guides.BASE_GUIDE_SHA256
        assert result["labels"] == [
            {
                "asset_sha256": first,
                "role": "first_frame",
                "kind": "image",
                "label": "Picture 1",
                "at_seconds": None,
            }
        ]
        assert result["input_tokens"] == 9000 and result["warnings"] == []
        assert result["truncated"] is False
        kept = Path(str(result["prompt_path"]))
        assert kept.is_relative_to(tmp_path / "data" / "refinements")
        assert kept.read_text() == BASE_REPLY
        sent = fake.chat_requests[-1]
        assert guides.BASE_GUIDE in sent["messages"][0]["content"]
        assert "<Picture 1>" in sent["messages"][1]["content"]
        # The same input is the same operation; a second start sends nothing.
        again = await studio.invoke(
            _invoke(REFINE_ID, {"op": "start", "input": payload})
        )
        assert again.payload is not None
        assert again.payload["operation_id"] == final["operation_id"]
        assert len(fake.chat_requests) == 1
        listing = await studio.invoke(_invoke(REFINE_ID, {"op": "list"}))
        assert listing.payload is not None and listing.payload["active"] == 0
        # The render scope did not see it.
        renders = await studio.invoke(_invoke(RENDER_ID, {"op": "list"}))
        assert renders.payload is not None and renders.payload["operations"] == []
        # A start bound to the reviewed digest runs; a stale digest is refused.
        bound = dict(payload, plan_digest=planned.payload["plan_digest"])
        bound_start = await studio.invoke(
            _invoke(REFINE_ID, {"op": "start", "input": bound})
        )
        assert bound_start.error is None
        stale = dict(payload, plan_digest="0" * 64)
        refused = await _run_refine(studio, stale, want=("failed",))
        assert refused["error"] == "the plan changed since it was reviewed"
    finally:
        await studio.stop()


async def test_refine_refusals_and_failures_are_operator_safe(tmp_path: Path) -> None:
    from foxlight_video_studio import refine as module

    # No ready chat card: a definite refusal before anything is sent.
    studio = _studio(tmp_path / "a", FakeChat(chat_ready=False))
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        final = await _run_refine(studio, {"prompt": "p"}, want=("failed",))
        assert final["error"] == "no text-generation model is placed and ready"
    finally:
        await studio.stop()
    # A keyframe the library does not hold.
    studio = _studio(tmp_path / "b", FakeChat())
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        final = await _run_refine(
            studio,
            {
                "prompt": "p",
                "references": [{"role": "first_frame", "asset_sha256": "9" * 64}],
            },
            want=("failed",),
        )
        assert final["error"] == "a referenced asset is not in the library"
    finally:
        await studio.stop()
    # The chat model refuses; the reply is unusable; the bound passes.
    cases: list[tuple[FakeChat, str]] = [
        (FakeChat(status=400), "the chat model refused the request"),
        (FakeChat(body={"choices": []}), "the chat model's reply could not be used"),
        (FakeChat(reply="<think>nothing</think>"), "the chat model returned no prompt"),
        # The engine failed after the status was committed: its envelope in
        # the 200 body carries the reason, and the reason is what is shown.
        (
            FakeChat(
                body={
                    "error": {
                        "message": "the request exceeds the\n available context size",
                        "type": "invalid_request_error",
                        "code": 400,
                    }
                }
            ),
            "the chat model failed: the request exceeds the available context size",
        ),
    ]
    for index, (fake, error) in enumerate(cases):
        studio = _studio(tmp_path / f"case-{index}", fake)
        studio.refine_runner.poll_seconds = 0.01
        await studio.start()
        try:
            final = await _run_refine(studio, {"prompt": "p"}, want=("failed",))
            assert final["error"] == error
        finally:
            await studio.stop()
    assert module.MAX_OUTPUT_TOKENS >= 1500


async def test_refine_bound_cancel_and_restart(tmp_path: Path) -> None:
    """A slow model hits the bound; a cancel stops one; a restart cannot resume."""
    from foxlight_video_studio.child import Studio as StudioClass

    class SlowChat(FakeChat):
        async def handler(self, request: httpx.Request) -> httpx.Response:  # type: ignore[override]
            if request.url.path == "/v1/chat/completions":
                await asyncio.sleep(5)
            return FakeChat.handler(self, request)

    fake = SlowChat()
    studio = _studio(tmp_path / "bound", fake)
    studio.refine_runner.poll_seconds = 0.01
    studio.refine_adapter.timeout_seconds = 0.05
    await studio.start()
    try:
        final = await _run_refine(studio, {"prompt": "p"}, want=("failed",))
        assert final["error"] == "the chat model did not answer within the refine bound"
    finally:
        await studio.stop()

    fake = SlowChat()
    studio = _studio(tmp_path / "cancel", fake)
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        started = await studio.invoke(
            _invoke(REFINE_ID, {"op": "start", "input": {"prompt": "c"}})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        await eventually(lambda: bool(studio.refine_adapter._jobs))  # pyright: ignore[reportPrivateUsage]
        cancelled = await studio.invoke(
            _invoke(REFINE_ID, {"op": "cancel", "operation_id": operation_id})
        )
        assert cancelled.error is None
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(REFINE_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "cancelled":
                break
            await asyncio.sleep(0.01)
        else:
            raise AssertionError("cancel never became terminal")
    finally:
        await studio.stop()

    fake = SlowChat()
    startup = _startup(tmp_path / "restart")
    studio = StudioClass(startup, tmp_path / "restart" / "data", fake.api())
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    started = await studio.invoke(
        _invoke(REFINE_ID, {"op": "start", "input": {"prompt": "r"}})
    )
    assert started.payload is not None
    operation_id = str(started.payload["operation_id"])
    await eventually(lambda: bool(studio.refine_adapter._jobs))  # pyright: ignore[reportPrivateUsage]
    await studio.stop()
    reborn = StudioClass(startup, tmp_path / "restart" / "data", SlowChat().api())
    reborn.refine_runner.poll_seconds = 0.01
    await reborn.start()
    try:
        for _ in range(500):
            reply = await reborn.invoke(
                _invoke(REFINE_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "failed":
                break
            await asyncio.sleep(0.01)
        else:
            raise AssertionError("the interrupted refinement never settled")
        assert reply.payload["error"] == (
            "the refinement did not survive a restart; start it again"
        )
    finally:
        await reborn.stop()


async def test_assets_descriptor_drives_the_library(tmp_path: Path) -> None:
    fake = FakeChat()
    studio = _studio(tmp_path, fake)
    source = tmp_path / "first.png"
    source.write_bytes(PNG)
    await studio.start()
    try:
        empty = await studio.invoke(_invoke(ASSETS_ID, {"op": "list"}))
        assert empty.payload == {
            "assets": [],
            "count": 0,
            "truncated": False,
            "imported": None,
        }
        imported = await studio.invoke(
            _invoke(ASSETS_ID, {"op": "import", "path": str(source)})
        )
        assert imported.error is None and imported.payload is not None
        digest = hashlib.sha256(PNG).hexdigest()
        assert imported.payload["imported"] == digest
        assets = imported.payload["assets"]
        assert isinstance(assets, list) and len(assets) == 1
        record = assets[0]
        assert isinstance(record, dict)
        assert record["sha256"] == digest and record["kind"] == "image"
        assert record["media_type"] == "image/png" and record["size_bytes"] == len(PNG)
        labelled = await studio.invoke(
            _invoke(ASSETS_ID, {"op": "label", "asset_sha256": digest, "label": "fox"})
        )
        assert labelled.payload is not None
        first = labelled.payload["assets"]
        assert isinstance(first, list) and isinstance(first[0], dict)
        assert first[0]["label"] == "fox"
        # The library entry is what a render attaches.
        plan = await studio.invoke(
            _invoke(
                PLAN_ID,
                {
                    "prompt": "p",
                    "references": [{"role": "first_frame", "asset_sha256": digest}],
                },
            )
        )
        assert plan.error is None and plan.payload is not None
        assert plan.payload["mode"] == "fl2va"
        refused = await studio.invoke(
            _invoke(ASSETS_ID, {"op": "import", "path": "nope"})
        )
        assert refused.error == "provider_error"
        bad_shape = await studio.invoke(_invoke(ASSETS_ID, {"op": "label"}))
        assert bad_shape.error == "invalid_payload"
        removed = await studio.invoke(
            _invoke(ASSETS_ID, {"op": "remove", "asset_sha256": digest})
        )
        assert removed.payload is not None and removed.payload["count"] == 0
        gone = await studio.invoke(
            _invoke(ASSETS_ID, {"op": "remove", "asset_sha256": digest})
        )
        assert gone.error == "provider_error"
    finally:
        await studio.stop()


def test_refine_contracts_validate_shape() -> None:
    from foxlight_video_studio.contracts import (
        AssetsCall,
        RefineRequest,
        RefineResult,
    )

    with pytest.raises(ValidationError):
        AssetsCall(op="import")
    with pytest.raises(ValidationError):
        AssetsCall(op="label", asset_sha256="0" * 64)
    with pytest.raises(ValidationError):
        AssetsCall(op="remove")
    assert AssetsCall(op="list").path is None
    with pytest.raises(ValidationError):
        RefineRequest.model_validate_json(
            json.dumps(
                {
                    "prompt": "p",
                    "references": [
                        {"role": "first_frame", "asset_sha256": "1" * 64},
                        {"role": "first_frame", "asset_sha256": "2" * 64},
                    ],
                }
            )
        )
    with pytest.raises(ValidationError):
        RefineResult(
            prompt="",
            prompt_path="x",
            guide="base",
            guide_sha256="0" * 64,
            model="m",
            mode="t2va",
            elapsed_seconds=1.0,
        )
    from foxlight_video_studio.planning import derive_mode

    assert derive_mode(RefineRequest(prompt="p")) == "t2va"


async def test_long_rewrites_are_kept_whole_and_cut_to_the_journal_bound(
    tmp_path: Path,
) -> None:
    from skulk_capability_nodes.operations import MAX_RESULT_BYTES

    long_reply = BASE_REPLY + "\n\n" + ("Ünïcödé detail. " * 700)
    fake = FakeChat(reply=long_reply)
    studio = _studio(tmp_path, fake)
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        final = await _run_refine(studio, {"prompt": "p"}, want=("succeeded",))
        result = final["result"]
        assert isinstance(result, dict) and result["truncated"] is True
        prompt = str(result["prompt"])
        whole = long_reply.strip()
        assert whole.startswith(prompt) and len(prompt) < len(whole)
        assert Path(str(result["prompt_path"])).read_text() == whole
        assert any("cut" in str(w) for w in list(result["warnings"]))  # type: ignore[arg-type]
        encoded = json.dumps(result, sort_keys=True, separators=(",", ":")).encode()
        assert len(encoded) <= MAX_RESULT_BYTES
    finally:
        await studio.stop()


def test_refine_journal_has_its_own_bound(tmp_path: Path) -> None:
    """A short render timeout does not cut a refinement short."""
    startup = _startup(tmp_path)
    startup = startup.model_copy(
        update={
            "configuration": {
                "skulk_api_url": "http://skulk.test",
                "render_timeout_seconds": 60,
                "refine_timeout_seconds": 900,
            }
        }
    )
    studio = Studio(startup, tmp_path / "data", FakeChat().api())
    assert studio.journal.bounds.max_runtime_seconds == 60
    assert studio.refine_journal.bounds.max_runtime_seconds == 900
    assert studio.refine_journal is not studio.journal
    assert (tmp_path / "data" / "refinements.sqlite3").exists()


def test_library_capacity_is_enforced(tmp_path: Path, monkeypatch: Any) -> None:
    from foxlight_video_studio import assets as module
    from foxlight_video_studio.assets import AssetLibrary, AssetRefused

    library = AssetLibrary(tmp_path / "assets")
    first = tmp_path / "a.png"
    first.write_bytes(PNG)
    second = tmp_path / "b.jpg"
    second.write_bytes(JPEG)
    monkeypatch.setattr(module, "MAX_LIBRARY_ASSETS", 1)
    digest = library.import_file(str(first))
    assert library.import_file(str(first)) == digest  # the same bytes: no growth
    with pytest.raises(AssetRefused):
        library.import_file(str(second))
    monkeypatch.setattr(module, "MAX_LIBRARY_ASSETS", 10)
    monkeypatch.setattr(module, "MAX_LIBRARY_BYTES", len(PNG) + 10)
    with pytest.raises(AssetRefused):
        library.import_file(str(second))
    assert library.report().count == 1
    assert not [p for p in (tmp_path / "assets").iterdir() if p.name.startswith(".")]


def test_fabric_managed_placements_never_route_video() -> None:
    """A steward placement of a video card is not a render host or readiness."""
    from foxlight_video_studio.planning import (
        default_h3_model,
        render_host,
    )

    nodes, _ = _fleet()
    stewarded = [
        PlacedModel(
            model_id=H3, node_ids=["n-render"], ready=True, system_role="steward"
        )
    ]
    assert render_host(_models()[0], nodes, stewarded) == (None, None)
    assert default_h3_model(_models(), nodes, stewarded) == H3
    ordinary = [PlacedModel(model_id=H3, node_ids=["n-render"], ready=True)]
    assert render_host(_models()[0], nodes, ordinary) == ("render-host", "comfy-rocm")


async def test_readiness_ignores_fabric_managed_video_placements(
    tmp_path: Path,
) -> None:
    steward_state = _state()
    steward_state["instances"]["inst-0"]["MlxRingInstance"]["systemRole"] = "steward"
    fake = FakeSkulk()
    fake.handler = lambda request: (  # type: ignore[method-assign]
        httpx.Response(200, json=steward_state)
        if request.url.path == "/state"
        else FakeSkulk.handler(fake, request)
    )
    studio = _studio(tmp_path, fake)
    report = await studio.readiness()
    await studio.stop()
    assert report.ready is False
    assert report.lanes and report.lanes[0].placed_models == ()
    assert any("not placed" in reason for reason in report.reasons)


async def test_refine_lookup_failures_are_definite_refusals(tmp_path: Path) -> None:
    """An API that does not answer before anything is sent: a retryable failure."""

    class Unreachable(FakeChat):
        def handler(self, request: httpx.Request) -> httpx.Response:
            if request.url.path in ("/v1/models", "/state"):
                raise httpx.ConnectError("down")
            return FakeChat.handler(self, request)

    studio = _studio(tmp_path, Unreachable())
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        final = await _run_refine(studio, {"prompt": "p"}, want=("failed",))
        assert final["error"] == "the Skulk API did not answer"
        assert final["backend_reference"] is None
    finally:
        await studio.stop()


async def test_incomplete_chat_replies_fail_the_refinement(tmp_path: Path) -> None:
    body: dict[str, Any] = {
        "choices": [
            {"index": 0, "message": {"content": BASE_REPLY}, "finish_reason": "length"}
        ]
    }
    studio = _studio(tmp_path, FakeChat(body=body))
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        final = await _run_refine(studio, {"prompt": "p"}, want=("failed",))
        assert final["error"] == "the chat model stopped before finishing the rewrite"
    finally:
        await studio.stop()
    api = FakeChat(body=body).api()
    try:
        reply = await api.chat_completion(
            CHAT, [], max_tokens=1, temperature=0.0, timeout_seconds=5
        )
        assert reply.finish_reason == "length"
    finally:
        await api.close()


async def test_refine_fits_the_rewrite_to_the_placement_window(tmp_path: Path) -> None:
    """A placement that states its context window settles the output budget
    before anything is sent: the base guide fits a small window with less
    room, the reference guides do not fit it at all and the refusal says the
    numbers, and a window the fleet does not state leaves the full allowance."""
    from foxlight_video_studio import refine as module

    # Base guide on a small window: sent, with the room that is left.
    fake = FakeChat(context=6000)
    studio = _studio(tmp_path / "base", fake)
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        final = await _run_refine(studio, {"prompt": "p"}, want=("succeeded",))
        assert final["state"] == "succeeded"
        sent = fake.chat_requests[0]["max_tokens"]
        assert module.MIN_OUTPUT_TOKENS <= sent < module.MAX_OUTPUT_TOKENS
    finally:
        await studio.stop()
    # Reference guides on the same window: refused before any request.
    fake = FakeChat(context=8192)
    studio = _studio(tmp_path / "reference", fake)
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        first = _add_asset(tmp_path / "reference", PNG, "png")
        clip = _add_asset(tmp_path / "reference", JPEG, "jpg")
        final = await _run_refine(
            studio,
            {
                "prompt": "p",
                "references": [
                    {"role": "first_frame", "asset_sha256": first},
                    {"role": "reference", "asset_sha256": clip},
                ],
            },
            want=("failed",),
        )
        error = str(final["error"])
        assert error.startswith("the reference guide and the intent need about ")
        assert f"{CHAT} holds 8192; use a chat model placed with at least " in error
        assert len(error) <= 256
        assert fake.chat_requests == []
    finally:
        await studio.stop()
    # No stated window: the full allowance, as before.
    fake = FakeChat()
    studio = _studio(tmp_path / "unstated", fake)
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        await _run_refine(studio, {"prompt": "p"}, want=("succeeded",))
        assert fake.chat_requests[0]["max_tokens"] == module.MAX_OUTPUT_TOKENS
    finally:
        await studio.stop()


def test_fleet_projection_carries_the_placement_window() -> None:
    import asyncio as aio

    fake = FakeChat(context=8192)
    _nodes, placed = aio.run(fake.api().fleet())
    windows = {p.model_id: p.context_tokens for p in placed}
    assert windows[CHAT] == 8192 and windows[H3] is None


def test_label_map_stays_readable(tmp_path: Path, monkeypatch: Any) -> None:
    from foxlight_video_studio import assets as module
    from foxlight_video_studio.assets import AssetLibrary, AssetRefused

    library = AssetLibrary(tmp_path / "assets")
    first = tmp_path / "a.png"
    first.write_bytes(PNG)
    second = tmp_path / "b.jpg"
    second.write_bytes(JPEG)
    one, two = library.import_file(str(first)), library.import_file(str(second))
    library.label(one, "first")
    monkeypatch.setattr(module, "MAX_LABELS_BYTES", 90)
    with pytest.raises(AssetRefused):
        library.label(two, "a label that will not fit beside the first")
    assert [a.label for a in library.report().assets if a.sha256 == one] == ["first"]


def test_listings_are_bounded_by_what_they_encode_to(
    tmp_path: Path, monkeypatch: Any
) -> None:
    from foxlight_video_studio import assets as module
    from foxlight_video_studio.assets import AssetLibrary

    library = AssetLibrary(tmp_path / "assets")
    digests: list[str] = []
    for index in range(6):
        source = tmp_path / f"{index}.png"
        source.write_bytes(PNG + bytes([index]))
        digests.append(library.import_file(str(source)))
        library.label(digests[-1], "🦊" * 20)
    full = library.report()
    assert full.count == 6 and len(full.assets) == 6 and not full.truncated
    monkeypatch.setattr(module, "MAX_REPORT_BYTES", 900)
    bounded = library.report()
    assert bounded.count == 6 and 0 < len(bounded.assets) < 6 and bounded.truncated
    encoded = json.dumps(
        json.loads(bounded.model_dump_json()), sort_keys=True, separators=(",", ":")
    ).encode()
    assert len(encoded) < 900 + 400


def test_existing_entries_under_a_digest_are_checked(tmp_path: Path) -> None:
    from foxlight_video_studio.assets import AssetLibrary, AssetRefused

    library = AssetLibrary(tmp_path / "assets")
    source = tmp_path / "a.png"
    source.write_bytes(PNG)
    digest = hashlib.sha256(PNG).hexdigest()
    entry = tmp_path / "assets" / f"{digest}.png"
    # A damaged entry (wrong bytes under the name) is replaced by the copy.
    entry.write_bytes(b"damaged")
    assert library.import_file(str(source)) == digest
    assert entry.read_bytes() == PNG
    # A link under the name is neither trusted nor replaced.
    entry.unlink()
    entry.symlink_to(source)
    with pytest.raises(AssetRefused):
        library.import_file(str(source))
    assert entry.is_symlink()
    entry.unlink()
    entry.mkdir()
    with pytest.raises(AssetRefused):
        library.import_file(str(source))
    assert not [p for p in (tmp_path / "assets").iterdir() if p.name.startswith(".")]


def test_a_cancelled_import_never_publishes(tmp_path: Path) -> None:
    from foxlight_video_studio.assets import AssetLibrary, ImportCancelled

    library = AssetLibrary(tmp_path / "assets")
    source = tmp_path / "big.png"
    source.write_bytes(PNG + b"\x00" * (3 << 20))
    calls = 0

    def gone() -> bool:
        nonlocal calls
        calls += 1
        return calls > 2

    with pytest.raises(ImportCancelled):
        library.import_file(str(source), gone)
    assert library.report().count == 0
    assert not [p for p in (tmp_path / "assets").iterdir() if p.name.startswith(".")]
    with pytest.raises(ImportCancelled):
        library.import_file(str(source), lambda: True)
    assert library.report().count == 0


async def test_an_import_past_the_call_budget_is_stopped(tmp_path: Path) -> None:
    """The call times out and the thread stops itself; nothing lands later."""
    from foxlight_video_studio import assets as module

    fake = FakeChat()
    studio = _studio(tmp_path, fake)
    source = tmp_path / "slow.png"
    source.write_bytes(PNG + b"\x00" * (2 << 20))
    original = module.AssetLibrary.import_file

    def slow(
        self: Any, path: str, cancelled: Callable[[], bool] = lambda: False
    ) -> str:
        def slowly() -> bool:
            time.sleep(0.05)
            return cancelled()

        return original(self, path, slowly)

    import time

    module.AssetLibrary.import_file = slow  # type: ignore[method-assign]
    try:
        call = _invoke(ASSETS_ID, {"op": "import", "path": str(source)})
        call = call.model_copy(update={"remaining_seconds": 0.1})
        reply = await studio.invoke(call)
        assert reply.error == "timeout"
        await asyncio.sleep(0.5)
        listing = await studio.invoke(_invoke(ASSETS_ID, {"op": "list"}))
        assert listing.payload is not None and listing.payload["count"] == 0
        assert not [
            p
            for p in (tmp_path / "data" / "assets").iterdir()
            if p.name.startswith(".")
        ]
    finally:
        module.AssetLibrary.import_file = original  # type: ignore[method-assign]
        await studio.stop()


# --- M5 deliverable 3: the Studio page ----------------------------------------


async def _page(studio: Studio) -> str:
    url = studio.server.url
    assert url is not None
    return url


async def test_page_is_served_under_its_ticket_only(tmp_path: Path) -> None:
    from foxlight_video_studio.guides import NOTICE

    studio = _studio(tmp_path, FakeChat())
    assert studio.server.url is None
    await studio.start()
    try:
        url = await _page(studio)
        assert url.startswith("http://127.0.0.1:") and url.endswith("/")
        async with httpx.AsyncClient() as browser:
            page = await browser.get(url)
            assert page.status_code == 200
            # No app is packed in a checkout: the root says so, and still
            # names the studio and the model.
            assert "no packed app" in page.text
            assert "MiniMax H3" in page.text and "Skulk Video Studio" in page.text
            assert page.headers["cache-control"] == "no-store"
            assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
            assert page.headers["x-content-type-options"] == "nosniff"
            head = await browser.head(url)
            assert head.status_code == 200 and head.content == b""
            notice = await browser.get(url + "notice")
            assert notice.status_code == 200 and NOTICE in notice.text
            assert "Powered by MiniMax H3" in notice.text
            for wrong in (
                url.replace("/s/", "/s/x"),
                url.rsplit("/s/", 1)[0] + "/",
                url.rsplit("/s/", 1)[0] + "/s/",
                url + "nothing",
                url + "api/nothing",
            ):
                reply = await browser.get(wrong)
                assert reply.status_code == 404, wrong
            assert (await browser.post(url + "api/nothing", json={})).status_code == 404
            assert (await browser.put(url + "api/plan", content=b"")).status_code == 404
    finally:
        await studio.stop()
    assert studio.server.url is None


async def test_a_packed_web_app_is_served_under_the_ticket(tmp_path: Path) -> None:
    """The built app is served at the ticket root, and under its old mount."""
    from foxlight_video_studio.webapp import WebApp

    build = tmp_path / "dist"
    (build / "assets").mkdir(parents=True)
    (build / "index.html").write_text(
        '<!doctype html><title>Skulk Video Studio</title><div id="root"></div>'
        '<script type="module" src="./assets/index-abc123.js"></script>'
    )
    (build / "assets" / "index-abc123.js").write_text("console.log('studio')")
    (build / "assets" / "index-abc123.js.map").write_text("{}")
    (build / "NOTICE-fonts.txt").write_text("Instrument Sans: OFL")
    (build / ".hidden").write_text("secret")
    studio = _studio(tmp_path, FakeChat())
    assert not studio.server.webapp.available
    studio.server.webapp = WebApp(build)
    assert studio.server.webapp.available
    await studio.start()
    try:
        url = await _page(studio)
        async with httpx.AsyncClient() as browser:
            page = await browser.get(url)
            assert page.status_code == 200
            # The old mount answers the same page for bookmarks from before.
            mounted = await browser.get(url + "app/")
            assert mounted.status_code == 200 and mounted.text == page.text
            named = await browser.get(url + "app/index.html")
            assert named.status_code == 200 and named.text == page.text
            assert 'id="root"' in page.text and "Skulk Video Studio" in page.text
            assert page.headers["content-type"] == "text/html; charset=utf-8"
            assert page.headers["cache-control"] == "no-store"
            policy = page.headers["content-security-policy"]
            # The app's own modules and fonts may load; nothing external, no
            # framing, no forms.
            assert "script-src 'self'" in policy and "font-src 'self'" in policy
            assert "'unsafe-inline'" not in policy.split("style-src")[0]
            assert "frame-ancestors 'none'" in policy and "base-uri 'none'" in policy
            assert policy.count("Content-Security-Policy") == 0
            script = await browser.get(url + "assets/index-abc123.js")
            assert script.status_code == 200 and script.text == "console.log('studio')"
            assert (
                await browser.get(url + "app/assets/index-abc123.js")
            ).text == script.text
            # A top-level packed file (the fonts notice) is served by name.
            fonts = await browser.get(url + "NOTICE-fonts.txt")
            assert fonts.status_code == 200 and "OFL" in fonts.text
            assert script.headers["content-type"] == "text/javascript; charset=utf-8"
            assert (
                script.headers["cache-control"] == "public, max-age=31536000, immutable"
            )
            # The API and media routes stay beside the app.
            assert (await browser.get(url + "api/readiness")).status_code == 200
            # Nothing outside the build's manifest is served: an unlisted
            # suffix, a hidden file, a missing file, a path escape.
            for wrong in (
                url + "app/assets/index-abc123.js.map",
                url + "app/.hidden",
                url + "app/assets/other.js",
                url + "app/../index.html",
                url + "app/index.html/",
                url + "app",
                url + "index.html",
                url + "assets/",
                url + "assets/../index.html",
            ):
                reply = await browser.get(wrong)
                assert reply.status_code == 404, wrong
    finally:
        await studio.stop()


async def test_page_api_plans_renders_and_serves_the_clip(tmp_path: Path) -> None:
    fake = FakeChat()
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        url = await _page(studio)
        async with httpx.AsyncClient() as browser:
            ready = await browser.post(url + "api/readiness", json={})
            assert ready.status_code == 200 and ready.json()["ready"] is True
            planned = await browser.post(url + "api/plan", json={"prompt": "a fox"})
            assert planned.status_code == 200
            plan = planned.json()
            assert plan["display_name"] == "MiniMax H3" and plan["render_host"]
            refused = await browser.post(
                url + "api/plan", json={"prompt": "a fox", "seconds": 40}
            )
            assert (
                refused.status_code == 409 and "clip length" in refused.json()["error"]
            )
            invalid = await browser.post(url + "api/plan", json={"prompt": ""})
            assert invalid.status_code == 400
            started = await browser.post(
                url + "api/render",
                json={
                    "op": "start",
                    "input": {
                        "prompt": "a fox",
                        "seed": plan["seed"],
                        "plan_digest": plan["plan_digest"],
                    },
                },
            )
            assert started.status_code == 200 and started.json()["state"] == "queued"
            operation_id = started.json()["operation_id"]
            final: dict[str, Any] | None = None
            for _ in range(800):
                status = await browser.post(
                    url + "api/render",
                    json={"op": "status", "operation_id": operation_id},
                )
                if status.json()["state"] in ("succeeded", "failed", "cancelled"):
                    final = status.json()
                    break
                await asyncio.sleep(0.01)
            assert final is not None and final["state"] == "succeeded", final
            listing = await browser.post(url + "api/render", json={"op": "list"})
            assert listing.json()["operations"][0]["operation_id"] == operation_id
            name = Path(final["result"]["video_path"]).name
            whole = await browser.get(url + "media/renders/" + name)
            assert whole.status_code == 200 and whole.content == fake.clip
            assert whole.headers["content-type"] == "video/mp4"
            assert whole.headers["accept-ranges"] == "bytes"
            part = await browser.get(
                url + "media/renders/" + name, headers={"Range": "bytes=4-9"}
            )
            assert part.status_code == 206 and part.content == fake.clip[4:10]
            assert part.headers["content-range"] == f"bytes 4-9/{len(fake.clip)}"
            tail = await browser.get(
                url + "media/renders/" + name, headers={"Range": "bytes=-5"}
            )
            assert tail.status_code == 206 and tail.content == fake.clip[-5:]
            open_ended = await browser.get(
                url + "media/renders/" + name, headers={"Range": "bytes=70-"}
            )
            assert (
                open_ended.status_code == 206 and open_ended.content == fake.clip[70:]
            )
            bad = await browser.get(
                url + "media/renders/" + name, headers={"Range": "bytes=999-"}
            )
            assert bad.status_code == 416
            thumb_name = Path(final["result"]["thumbnail_path"]).name
            thumb = await browser.get(url + "media/renders/" + thumb_name)
            assert (
                thumb.status_code == 200
                and thumb.headers["content-type"] == "image/jpeg"
            )
            for wrong in (
                "../operations.sqlite3",
                "nothing.mp4",
                "clip.txt",
                "a" * 200 + ".mp4",
            ):
                assert (
                    await browser.get(url + "media/renders/" + wrong)
                ).status_code == 404
            # A link planted under a media name is not followed.
            (tmp_path / "data" / "renders" / "planted.mp4").symlink_to(
                tmp_path / "data" / "operations.sqlite3"
            )
            assert (
                await browser.get(url + "media/renders/planted.mp4")
            ).status_code == 404
    finally:
        await studio.stop()


async def test_page_uploads_into_the_library_and_serves_previews(
    tmp_path: Path,
) -> None:
    studio = _studio(tmp_path, FakeChat())
    await studio.start()
    try:
        url = await _page(studio)
        digest = hashlib.sha256(PNG).hexdigest()
        async with httpx.AsyncClient() as browser:
            uploaded = await browser.put(url + "api/assets/upload", content=PNG)
            assert uploaded.status_code == 200, uploaded.text
            body = uploaded.json()
            assert body["imported"] == digest and body["assets"][0]["sha256"] == digest
            again = await browser.put(url + "api/assets/upload", content=PNG)
            assert again.json()["count"] == 1
            preview = await browser.get(url + "media/assets/" + digest)
            assert preview.status_code == 200 and preview.content == PNG
            assert preview.headers["content-type"] == "image/png"
            part = await browser.get(
                url + "media/assets/" + digest, headers={"Range": "bytes=0-3"}
            )
            assert part.status_code == 206 and part.content == PNG[:4]
            assert (
                await browser.get(url + "media/assets/" + "0" * 64)
            ).status_code == 404
            assert (
                await browser.get(url + "media/assets/not-a-digest")
            ).status_code == 404
            labelled = await browser.post(
                url + "api/assets",
                json={"op": "label", "asset_sha256": digest, "label": "fox"},
            )
            assert labelled.json()["assets"][0]["label"] == "fox"
            planned = await browser.post(
                url + "api/plan",
                json={
                    "prompt": "p",
                    "references": [{"role": "first_frame", "asset_sha256": digest}],
                },
            )
            assert planned.json()["mode"] == "fl2va"
            text = await browser.put(
                url + "api/assets/upload", content=b"not media at all, just text"
            )
            assert text.status_code == 409
            removed = await browser.post(
                url + "api/assets", json={"op": "remove", "asset_sha256": digest}
            )
            assert removed.json()["count"] == 0
            assert (
                await browser.get(url + "media/assets/" + digest)
            ).status_code == 404
    finally:
        await studio.stop()


async def test_page_refuses_cross_site_short_and_oversized_bodies(
    tmp_path: Path,
) -> None:
    import socket

    studio = _studio(tmp_path, FakeChat())
    await studio.start()
    try:
        url = await _page(studio)
        async with httpx.AsyncClient() as browser:
            for headers in (
                {"Origin": "http://evil.example"},
                {"Sec-Fetch-Site": "cross-site"},
                {"Origin": "http://127.0.0.1:1"},
            ):
                reply = await browser.post(
                    url + "api/readiness", json={}, headers=headers
                )
                assert reply.status_code == 403, headers
                put = await browser.put(
                    url + "api/assets/upload", content=PNG, headers=headers
                )
                assert put.status_code == 403
            origin = url.rsplit("/s/", 1)[0]
            fine = await browser.post(
                url + "api/readiness",
                json={},
                headers={"Origin": origin, "Sec-Fetch-Site": "same-origin"},
            )
            assert fine.status_code == 200
            big = await browser.post(
                url + "api/plan", content=b"{" + b" " * (1 << 20) + b"}"
            )
            assert big.status_code == 400
            assert (
                await browser.post(url + "api/plan", content=b"[1]")
            ).status_code == 400
            assert (
                await browser.post(url + "api/plan", content=b"{nope")
            ).status_code == 400
        # A body shorter than it declared stores nothing.
        host, port = url.removeprefix("http://").split("/", 1)[0].split(":")
        path = "/" + url.split("/", 3)[3] + "api/assets/upload"

        def short_upload() -> None:
            with socket.create_connection((host, int(port)), timeout=5) as raw:
                raw.sendall(
                    (
                        f"PUT {path} HTTP/1.0\r\nHost: {host}:{port}\r\n"
                        f"Content-Length: {len(PNG) + 500}\r\n\r\n"
                    ).encode()
                    + PNG
                )

        def no_length() -> int:
            with socket.create_connection((host, int(port)), timeout=5) as raw:
                raw.sendall(
                    f"PUT {path} HTTP/1.0\r\nHost: {host}:{port}\r\n\r\n".encode()
                )
                head = raw.recv(64)
            return int(head.split(b" ")[1])

        assert await asyncio.to_thread(no_length) == 411
        await asyncio.to_thread(short_upload)
        await asyncio.sleep(0.3)
        assert studio.assets.report().count == 0
        assert not [
            p
            for p in (tmp_path / "data" / "assets").iterdir()
            if p.name.startswith(".")
        ]
    finally:
        await studio.stop()


async def test_surfaces_report_the_page_and_the_configured_comfy_link(
    tmp_path: Path,
) -> None:
    from foxlight_video_studio.contracts import StudioSettings

    studio = _studio(tmp_path / "a", FakeChat())
    before = {r.surface_id: r for r in studio.surfaces()}
    assert before["studio"].ready is False and before["studio"].url is None
    await studio.start()
    try:
        during = {r.surface_id: r for r in studio.surfaces()}
        assert (
            during["studio"].ready is True and during["studio"].url == studio.server.url
        )
        assert during["comfy"].ready is False and during["comfy"].url is None
    finally:
        await studio.stop()
    after = {r.surface_id: r for r in studio.surfaces()}
    assert after["studio"].ready is False
    startup = _startup(tmp_path / "b").model_copy(
        update={
            "configuration": {
                "skulk_api_url": "http://skulk.test",
                "comfy_url": "http://127.0.0.1:8188/",
            }
        }
    )
    configured = Studio(startup, tmp_path / "b" / "data", FakeChat().api())
    comfy = {r.surface_id: r for r in configured.surfaces()}["comfy"]
    assert comfy.ready is True and comfy.url == "http://127.0.0.1:8188/"
    await configured.stop()
    for bad in (
        "ftp://host/",
        "http://user:pw@host/",
        "http://host/?x=1",
        "http://host/#f",
        "host:8188",
    ):
        with pytest.raises(ValidationError):
            StudioSettings(comfy_url=bad)
    assert StudioSettings(comfy_url="https://render-host.tail/comfy/").comfy_url


async def test_page_serves_kept_refinements(tmp_path: Path) -> None:
    fake = FakeChat()
    studio = _studio(tmp_path, fake)
    studio.refine_runner.poll_seconds = 0.01
    await studio.start()
    try:
        url = await _page(studio)
        async with httpx.AsyncClient() as browser:
            started = await browser.post(
                url + "api/refine", json={"op": "start", "input": {"prompt": "a fox"}}
            )
            operation_id = started.json()["operation_id"]
            for _ in range(800):
                status = await browser.post(
                    url + "api/refine",
                    json={"op": "status", "operation_id": operation_id},
                )
                if status.json()["state"] == "succeeded":
                    break
                assert status.json()["state"] not in ("failed", "cancelled")
                await asyncio.sleep(0.01)
            else:
                raise AssertionError("the refinement never succeeded")
            kept = await browser.get(url + "api/refinement/" + operation_id)
            assert kept.status_code == 200 and kept.text == BASE_REPLY
            assert kept.headers["content-type"].startswith("text/plain")
            assert (await browser.get(url + "api/refinement/../x")).status_code == 404
            assert (
                await browser.get(url + "api/refinement/unknown-op")
            ).status_code == 404
    finally:
        await studio.stop()


def test_ranges_are_parsed_strictly() -> None:
    from foxlight_video_studio.server import Refused, split_range

    assert split_range(None, 10) is None
    assert split_range("bytes=0-3", 10) == (0, 3)
    assert split_range("bytes=8-", 10) == (8, 9)
    assert split_range("bytes=-4", 10) == (6, 9)
    assert split_range("bytes=-40", 10) == (0, 9)
    assert split_range("bytes=2-99", 10) == (2, 9)
    for bad in (
        "bytes=",
        "bytes=-",
        "bytes=5-2",
        "bytes=10-",
        "items=0-1",
        "bytes=0-1,3-4",
    ):
        with pytest.raises(Refused):
            split_range(bad, 10)
    with pytest.raises(Refused):
        split_range("bytes=0-0", 0)


def _reader(content: bytes) -> Callable[[int], bytes]:
    view = memoryview(content)
    offset = 0

    def read(size: int) -> bytes:
        nonlocal offset
        chunk = bytes(view[offset : offset + size])
        offset += len(chunk)
        return chunk

    return read


def test_a_short_re_upload_keeps_the_asset_it_duplicates(tmp_path: Path) -> None:
    """An interrupted re-upload of bytes already held takes nothing back."""
    from foxlight_video_studio.assets import AssetLibrary, AssetRefused

    library = AssetLibrary(tmp_path / "assets")
    digest = library.import_stream(_reader(PNG), len(PNG))
    library.label(digest, "keep")
    with pytest.raises(AssetRefused):
        library.import_stream(_reader(PNG), len(PNG) + 100)
    report = library.report()
    assert report.count == 1 and report.assets[0].label == "keep"
    # A short upload of new bytes stores nothing.
    with pytest.raises(AssetRefused):
        library.import_stream(_reader(JPEG), len(JPEG) + 1)
    assert library.report().count == 1


def test_concurrent_imports_respect_the_capacity(
    tmp_path: Path, monkeypatch: Any
) -> None:
    import threading

    from foxlight_video_studio import assets as module
    from foxlight_video_studio.assets import AssetLibrary, AssetRefused

    library = AssetLibrary(tmp_path / "assets")
    monkeypatch.setattr(module, "MAX_LIBRARY_ASSETS", 1)
    gate = threading.Barrier(4)
    outcomes: list[str] = []

    def ingest(index: int) -> None:
        content = PNG + bytes([index]) * (1 << 16)
        served = [False]

        def read(size: int) -> bytes:
            if not served[0]:
                served[0] = True
                gate.wait(timeout=5)
                return content
            return b""

        try:
            library.import_stream(read, len(content))
            outcomes.append("ok")
        except AssetRefused:
            outcomes.append("refused")

    threads = [threading.Thread(target=ingest, args=(i,)) for i in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)
    assert sorted(outcomes) == ["ok", "refused", "refused", "refused"]
    assert library.report().count == 1
    assert not [p for p in (tmp_path / "assets").iterdir() if p.name.startswith(".")]


def test_abandoned_import_temporaries_are_swept_on_start(tmp_path: Path) -> None:
    import os
    import time

    from foxlight_video_studio.assets import AssetLibrary

    directory = tmp_path / "assets"
    directory.mkdir(mode=0o700)
    stale = directory / ".import-stale"
    stale.write_bytes(b"half")
    old = time.time() - 7200
    os.utime(stale, (old, old))
    fresh = directory / ".import-fresh"
    fresh.write_bytes(b"still copying")
    AssetLibrary(directory)
    assert not stale.exists() and fresh.exists()


def test_comfy_link_ports_are_validated() -> None:
    from foxlight_video_studio.contracts import StudioSettings

    for bad in ("http://render:notaport/", "http://render:70000/", "http://:8188/"):
        with pytest.raises(ValidationError):
            StudioSettings(comfy_url=bad)
    assert StudioSettings(comfy_url="http://render:8188/").comfy_url


async def test_a_blank_seed_is_chosen_at_plan_time_and_binds_the_start(
    tmp_path: Path,
) -> None:
    """Every plan names the seed it renders with, so a clip can be run again
    or varied; a start sends that seed back, and its status echoes the input
    the page builds the next run from."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        plan = await studio.invoke(_invoke(PLAN_ID, {"prompt": "a fox"}))
        assert plan.payload is not None
        seed = plan.payload["seed"]
        assert isinstance(seed, int) and 0 <= seed <= 2**32 - 1
        digest = str(plan.payload["plan_digest"])
        # The plan verb of the render descriptor chooses one too.
        via_verb = await studio.invoke(
            _invoke(RENDER_ID, {"op": "plan", "input": {"prompt": "a fox"}})
        )
        assert via_verb.payload is not None and '"seed":' in str(
            via_verb.payload["summary"]
        )
        # The effective input is what a descriptor client starts with.
        effective = via_verb.payload["input"]
        assert isinstance(effective, dict) and effective["prompt"] == "a fox"
        assert isinstance(effective["seed"], int)
        assert effective["plan_digest"] == via_verb.payload["plan_digest"]
        payload: dict[str, JsonValue] = {
            "prompt": "a fox",
            "seed": seed,
            "plan_digest": digest,
        }
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": payload})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        reply = started
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                break
            await asyncio.sleep(0.01)
        assert reply.payload is not None and reply.payload["state"] == "succeeded"
        assert reply.payload["input"] == payload
        assert fake.created and fake.created[-1]["seed"] == seed
        listed = await studio.invoke(_invoke(RENDER_ID, {"op": "list"}))
        assert listed.payload is not None
        operations = listed.payload["operations"]
        assert isinstance(operations, list) and all(
            isinstance(row, dict) and row["input"] is None for row in operations
        )
        # A start that drops the seed the plan chose is not the reviewed plan.
        dropped = await studio.invoke(
            _invoke(
                RENDER_ID,
                {"op": "start", "input": {"prompt": "a fox", "plan_digest": digest}},
            )
        )
        assert dropped.payload is not None
        dropped_id = str(dropped.payload["operation_id"])
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": dropped_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] == "failed":
                break
            await asyncio.sleep(0.01)
        assert reply.payload["error"] == "the plan changed since it was reviewed"
    finally:
        await studio.stop()


async def test_a_rendering_host_is_still_ready_and_reported_busy(
    tmp_path: Path,
) -> None:
    """A render in flight does not unplace the model: the report stays ready
    and says busy, and a plan still names the host so the next render queues."""
    fake = FakeSkulk()
    rendering = _state()
    rendering["runners"]["runner-0-n-render"] = {"RunnerRunning": {}}
    fake.handler = lambda request: (  # type: ignore[method-assign]
        httpx.Response(200, json=rendering)
        if request.url.path == "/state"
        else FakeSkulk.handler(fake, request)
    )
    studio = _studio(tmp_path, fake)
    try:
        report = await studio.readiness()
        assert report.ready and report.busy and report.reasons == ()
        plan = await studio.plan({"prompt": "a fox", "seed": 1})
        assert plan.render_host == "render-host"
    finally:
        await studio.api.close()


async def test_a_batch_groups_renders_without_touching_the_render(
    tmp_path: Path,
) -> None:
    """A sweep's members carry a batch id: it never reaches the engine, it is
    not part of the plan or its digest, and a status echoes it so the page
    can group the members."""
    with pytest.raises(ValidationError):
        RenderRequest(prompt="p", batch="not ok/here")
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        bare = await studio.invoke(_invoke(PLAN_ID, {"prompt": "a fox", "seed": 7}))
        tagged = await studio.invoke(
            _invoke(PLAN_ID, {"prompt": "a fox", "seed": 7, "batch": "sweep-1"})
        )
        assert bare.payload is not None and tagged.payload is not None
        digest = str(bare.payload["plan_digest"])
        assert tagged.payload["plan_digest"] == digest
        payload: dict[str, JsonValue] = {
            "prompt": "a fox",
            "seed": 7,
            "batch": "sweep-1",
            "plan_digest": digest,
        }
        started = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": payload})
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        reply = started
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                break
            await asyncio.sleep(0.01)
        assert reply.payload is not None and reply.payload["state"] == "succeeded"
        assert reply.payload["input"] == payload
        assert "batch" not in fake.created[-1] and fake.created[-1]["seed"] == 7
    finally:
        await studio.stop()


def _png_bytes(width: int, height: int) -> bytes:
    import struct

    return (
        b"\x89PNG\r\n\x1a\n"
        + struct.pack(">I", 13)
        + b"IHDR"
        + struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    )


def _jpeg_bytes(width: int, height: int) -> bytes:
    import struct

    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00" + bytes(9)
    dqt = b"\xff\xdb" + struct.pack(">H", 67) + bytes(65)
    sof0 = b"\xff\xc0" + struct.pack(">HBHHB", 17, 8, height, width, 3) + bytes(9)
    return b"\xff\xd8" + app0 + dqt + sof0


def _heic_bytes(width: int, height: int, *, phone: bool = False) -> bytes:
    """A HEIC box tree; ``phone`` adds a thumbnail item listed first and a
    quarter-turn rotation on the primary, the way a portrait photo is stored."""
    import struct

    def box(kind: bytes, payload: bytes) -> bytes:
        return struct.pack(">I", 8 + len(payload)) + kind + payload

    ispe = box(b"ispe", bytes(4) + struct.pack(">II", width, height))
    if not phone:
        ipco = box(b"ipco", box(b"hvcC", bytes(6)) + ispe)
        meta = box(b"meta", bytes(4) + box(b"hdlr", bytes(24)) + box(b"iprp", ipco))
        return box(b"ftyp", b"heic" + bytes(4) + b"mif1heic") + meta
    thumb = box(b"ispe", bytes(4) + struct.pack(">II", 320, 240))
    irot = box(b"irot", b"\x01")
    ipco = box(b"ipco", thumb + box(b"hvcC", bytes(6)) + ispe + irot)
    ipma = box(
        b"ipma",
        bytes(4)
        + struct.pack(">I", 2)
        + struct.pack(">HB", 2, 1)
        + bytes([1])
        + struct.pack(">HB", 1, 3)
        + bytes([2, 3, 4]),
    )
    pitm = box(b"pitm", bytes(4) + struct.pack(">H", 1))
    meta = box(
        b"meta", bytes(4) + box(b"hdlr", bytes(24)) + pitm + box(b"iprp", ipco + ipma)
    )
    return box(b"ftyp", b"heic" + bytes(4) + b"mif1heic") + meta


def test_image_shapes_are_read_from_headers_alone(tmp_path: Path) -> None:
    import struct

    from foxlight_video_studio.assets import sniff
    from foxlight_video_studio.media import (
        asset_dimensions,
        dimensions_from_header,
    )

    body = (
        b"WEBPVP8X"
        + struct.pack("<I", 10)
        + bytes(4)
        + (999).to_bytes(3, "little")
        + (499).to_bytes(3, "little")
    )
    webp = b"RIFF" + struct.pack("<I", len(body)) + body
    assert dimensions_from_header(_png_bytes(1920, 1080)) == (1920, 1080)
    assert dimensions_from_header(_jpeg_bytes(640, 480)) == (640, 480)
    assert dimensions_from_header(webp) == (1000, 500)
    assert dimensions_from_header(_png_bytes(8, 8)[:20]) is None
    assert dimensions_from_header(b"GIF89a" + struct.pack("<HH", 320, 200)) == (
        320,
        200,
    )
    assert dimensions_from_header(b"\xff\xd8\xff\xda\x00\x02") is None
    # A zero-length segment cannot advance the cursor: no shape, no loop.
    assert dimensions_from_header(b"\xff\xd8\xff\xe0\x00\x00" + bytes(64)) is None
    # A sideways phone photo: EXIF orientation 6 swaps the displayed axes.
    tiff = (
        b"MM\x00\x2a\x00\x00\x00\x08"
        + struct.pack(">H", 1)
        + struct.pack(">HHIHH", 0x0112, 3, 1, 6, 0)
        + bytes(4)
    )
    app1 = b"\xff\xe1" + struct.pack(">H", 8 + len(tiff)) + b"Exif\x00\x00" + tiff
    rotated = b"\xff\xd8" + app1 + _jpeg_bytes(4000, 3000)[2:]
    assert dimensions_from_header(rotated) == (3000, 4000)
    assert dimensions_from_header(_heic_bytes(4032, 3024)) == (4032, 3024)
    assert dimensions_from_header(_heic_bytes(4032, 3024, phone=True)) == (3024, 4032)
    orphan = _heic_bytes(4032, 3024, phone=True).replace(
        b"pitm" + bytes(4) + struct.pack(">H", 1),
        b"pitm" + bytes(4) + struct.pack(">H", 9),
    )
    assert dimensions_from_header(orphan) is None
    assert sniff(_heic_bytes(8, 8)[:32]) == "heic"
    assert sniff(b"GIF89a" + bytes(10)) == "gif"
    assert sniff(b"\x00\x00\x00\x18ftypisom" + bytes(20)) == "mp4"
    library = tmp_path / "assets"
    library.mkdir(mode=0o700)
    digest = hashlib.sha256(_png_bytes(1600, 900)).hexdigest()
    (library / f"{digest}.png").write_bytes(_png_bytes(1600, 900))
    assert asset_dimensions(library, digest) == (1600, 900)
    # A clip is never a shape; a missing digest is none; a link is refused.
    clip = "1" * 64
    (library / f"{clip}.mp4").write_bytes(b"\x00\x00\x00\x18ftypisom")
    assert asset_dimensions(library, clip) is None
    assert asset_dimensions(library, "2" * 64) is None
    linked = "3" * 64
    (library / f"{linked}.png").symlink_to(library / f"{digest}.png")
    assert asset_dimensions(library, linked) is None


async def test_a_keyframe_sets_the_canvas_when_nothing_else_says(
    tmp_path: Path,
) -> None:
    """With no size and no ratio, the first frame's shape decides the canvas;
    the plan says so; a start that omits the ratio re-plans to the same
    digest; the library lists the image's size; a plain reference never
    decides."""
    fake = FakeSkulk()
    (tmp_path / "data").mkdir(mode=0o700)
    library = tmp_path / "data" / "assets"
    library.mkdir(mode=0o700)
    wide = _png_bytes(1600, 900)
    digest = hashlib.sha256(wide).hexdigest()
    (library / f"{digest}.png").write_bytes(wide)
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        listed = await studio.assets_call({"op": "list"})
        assert listed.assets[0].width == 1600 and listed.assets[0].height == 900
        first: dict[str, JsonValue] = {
            "prompt": "a fox",
            "seed": 4,
            "references": [{"role": "first_frame", "asset_sha256": digest}],
        }
        plan = await studio.plan(first)
        assert plan.canvas_from == "keyframe" and plan.width > plan.height
        assert plan.width % 16 == 0 and plan.height % 16 == 0
        wide_plan = await studio.plan({**first, "aspect_ratio": "16:9"})
        assert wide_plan.canvas_from == "aspect_ratio"
        assert (wide_plan.width, wide_plan.height) == (plan.width, plan.height)
        plain = await studio.plan(
            {**first, "references": [{"role": "reference", "asset_sha256": digest}]}
        )
        assert plain.canvas_from == "card" and plain.width == plain.height
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {"op": "start", "input": {**first, "plan_digest": plan.plan_digest}},
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        reply = started
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                break
            await asyncio.sleep(0.01)
        assert reply.payload is not None and reply.payload["state"] == "succeeded", (
            reply.payload
        )
        assert fake.created[-1]["multipart"] is True
    finally:
        await studio.stop()


def test_a_still_declared_by_a_compatible_brand_is_imported_as_such(
    tmp_path: Path,
) -> None:
    """An AVIF whose major brand is generic names itself only in the
    compatible brands, past the first sixteen bytes; ingestion reads far
    enough to classify it, and a file shorter than the prefix still sniffs."""
    import struct

    from foxlight_video_studio.assets import AssetLibrary

    library = AssetLibrary(tmp_path / "assets")
    ftyp = b"mif1" + bytes(4) + b"mif1miafavif"
    avif = struct.pack(">I", 8 + len(ftyp)) + b"ftyp" + ftyp + bytes(64)
    source = tmp_path / "photo.bin"
    source.write_bytes(avif)
    digest = library.import_file(str(source))
    assert (tmp_path / "assets" / f"{digest}.avif").exists()
    assert library.report().assets[0].media_type == "image/avif"
    tiny = tmp_path / "tiny.png"
    tiny.write_bytes(_png_bytes(2, 2))
    assert (tmp_path / "assets" / f"{library.import_file(str(tiny))}.png").exists()


def test_timed_keyframes_are_validated_labelled_and_sent_with_their_times(
    tmp_path: Path,
) -> None:
    """A timed keyframe carries its time (no other role does), times are
    distinct and inside the clip, at most eight; refine labels them with
    their time and asks for the multi-keyframe alignment; a start sends the
    keyframe parts with keyframe_at values in order."""
    from foxlight_video_studio.contracts import AssetKind, RefineRequest
    from foxlight_video_studio.refine import assign_labels, build_messages

    with pytest.raises(ValidationError, match="at_seconds"):
        Reference(role="keyframe", asset_sha256="1" * 64)
    with pytest.raises(ValidationError, match="at_seconds"):
        Reference(role="reference", asset_sha256="1" * 64, at_seconds=1.0)
    with pytest.raises(ValidationError, match="distinct"):
        RenderRequest(
            prompt="p",
            references=(
                Reference(role="keyframe", asset_sha256="1" * 64, at_seconds=2.0),
                Reference(role="keyframe", asset_sha256="2" * 64, at_seconds=2.0),
            ),
        )
    with pytest.raises(ValidationError, match="past the end"):
        RenderRequest(
            prompt="p",
            seconds=4,
            references=(
                Reference(role="keyframe", asset_sha256="1" * 64, at_seconds=9.0),
            ),
        )
    first, mid, late = "1" * 64, "2" * 64, "3" * 64
    request = RefineRequest.model_validate_json(
        json.dumps(
            {
                "prompt": "p",
                "seconds": 4,
                "references": [
                    {"role": "keyframe", "asset_sha256": late, "at_seconds": 3.0},
                    {"role": "first_frame", "asset_sha256": first},
                    {"role": "keyframe", "asset_sha256": mid, "at_seconds": 1.5},
                ],
            }
        )
    )
    kinds: dict[str, AssetKind] = {first: "image", mid: "image", late: "image"}
    labels = assign_labels(request, kinds)
    assert [(item.label, item.role, item.at_seconds) for item in labels] == [
        ("Picture 1", "first_frame", None),
        ("Picture 2", "keyframe", 1.5),
        ("Picture 3", "keyframe", 3.0),
    ]
    user_turn = build_messages(request, "fl2va", "base", labels)[-1]["content"]
    assert "<Picture 2>: the frame of the target video at 1.50 seconds." in user_turn
    assert "multi-keyframe alignment instruction" in user_turn
    assert (
        "Picture 3 at 3.00 seconds" in user_turn
        and "Picture 1 at 0.00 seconds" in user_turn
    )
    assert "How the reference pictures align with the target video" in user_turn
    # A last frame is named by its own label, at the clip's end.
    ending = "4" * 64
    with_last = request.model_copy(
        update={
            "references": (
                *request.references,
                Reference(role="last_frame", asset_sha256=ending),
                Reference(role="reference", asset_sha256="5" * 64),
            )
        }
    )
    kinds = {**kinds, ending: "image", "5" * 64: "image"}
    labelled = assign_labels(with_last, kinds)
    turn = build_messages(with_last, "fl2va", "base", labelled)[-1]["content"]
    assert "Picture 4 at the end (4.00 seconds)" in turn
    # Timed anchors need a fixed length to refine against.
    from foxlight_video_studio.refine import RefineRefused

    with pytest.raises(RefineRefused, match="clip length"):
        assign_labels(request.model_copy(update={"seconds": None}), kinds)


async def test_a_render_sends_keyframe_parts_with_their_times(tmp_path: Path) -> None:
    fake = FakeSkulk()
    (tmp_path / "data").mkdir(mode=0o700)
    library = tmp_path / "data" / "assets"
    library.mkdir(mode=0o700)
    wide = _png_bytes(1600, 900)
    digest = hashlib.sha256(wide).hexdigest()
    (library / f"{digest}.png").write_bytes(wide)
    studio = _studio(tmp_path, fake)
    await studio.start()
    try:
        payload: dict[str, JsonValue] = {
            "prompt": "a fox",
            "seed": 3,
            "seconds": 4,
            "references": [
                {"role": "keyframe", "asset_sha256": digest, "at_seconds": 2.5},
                {"role": "keyframe", "asset_sha256": digest, "at_seconds": 1.0},
            ],
        }
        plan = await studio.plan(payload)
        # Timed keyframes alone: fl2va, and the earliest shapes the canvas.
        assert plan.mode == "fl2va" and plan.canvas_from == "keyframe"
        # With the length left to the card, an anchor past it is refused.
        late: dict[str, JsonValue] = {
            "prompt": "a fox",
            "references": [
                {"role": "keyframe", "asset_sha256": digest, "at_seconds": 99.0}
            ],
        }
        with pytest.raises(PlanError, match="past the end"):
            await studio.plan(late)
        # Distinct times that snap to one frame at the card's rate are refused.
        crowded: dict[str, JsonValue] = {
            "prompt": "a fox",
            "seconds": 4,
            "references": [
                {"role": "keyframe", "asset_sha256": digest, "at_seconds": 1.001},
                {"role": "keyframe", "asset_sha256": digest, "at_seconds": 1.002},
            ],
        }
        with pytest.raises(PlanError, match="same frame"):
            await studio.plan(crowded)
        # A timed keyframe at the very start competes with the first frame.
        doubled: dict[str, JsonValue] = {
            "prompt": "a fox",
            "seconds": 4,
            "references": [
                {"role": "first_frame", "asset_sha256": digest},
                {"role": "keyframe", "asset_sha256": digest, "at_seconds": 0.0},
            ],
        }
        with pytest.raises(PlanError, match="same frame"):
            await studio.plan(doubled)
        # A clip under a keyframe role is refused before anything is sent.
        clip_digest = hashlib.sha256(b"\x00\x00\x00\x18ftypisom").hexdigest()
        (library / f"{clip_digest}.mp4").write_bytes(b"\x00\x00\x00\x18ftypisom")
        clip_payload: dict[str, JsonValue] = {
            "prompt": "a fox",
            "seed": 5,
            "seconds": 4,
            "references": [
                {"role": "keyframe", "asset_sha256": clip_digest, "at_seconds": 1.0}
            ],
        }
        refused = await studio.invoke(
            _invoke(RENDER_ID, {"op": "start", "input": clip_payload})
        )
        assert refused.payload is not None
        refused_id = str(refused.payload["operation_id"])
        outcome = refused
        for _ in range(500):
            outcome = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": refused_id})
            )
            assert outcome.payload is not None
            if outcome.payload["state"] in ("succeeded", "failed"):
                break
            await asyncio.sleep(0.01)
        assert outcome.payload is not None and outcome.payload["state"] == "failed"
        assert outcome.payload["error"] == "a keyframe must be a picture in the library"
        assert plan.width > plan.height
        started = await studio.invoke(
            _invoke(
                RENDER_ID,
                {"op": "start", "input": {**payload, "plan_digest": plan.plan_digest}},
            )
        )
        assert started.payload is not None
        operation_id = str(started.payload["operation_id"])
        reply = started
        for _ in range(500):
            reply = await studio.invoke(
                _invoke(RENDER_ID, {"op": "status", "operation_id": operation_id})
            )
            assert reply.payload is not None
            if reply.payload["state"] in ("succeeded", "failed"):
                break
            await asyncio.sleep(0.01)
        assert reply.payload is not None and reply.payload["state"] == "succeeded", (
            reply.payload
        )
        assert fake.created[-1]["multipart"] is True
        raw = fake.multipart_bodies[-1]
        times = [
            part.split(b"\r\n\r\n", 1)[1].split(b"\r\n", 1)[0]
            for part in raw.split(b'name="keyframe_at"')[1:]
        ]
        assert times == [b"2.5", b"1.0"]
        assert raw.count(b'name="keyframe"; filename=') == 2
    finally:
        await studio.stop()


def _completed_job(fake: FakeSkulk, job_id: str) -> None:
    """A job the API still holds, finished, with a still and its digest."""
    fake.jobs[job_id] = {
        "id": job_id,
        "object": "video",
        "status": "completed",
        "progress": 100,
        "output": {
            "sha256": hashlib.sha256(fake.clip).hexdigest(),
            "size_bytes": len(fake.clip),
            "width": 768,
            "height": 768,
            "frame_count": 107,
            "fps": 24,
            "seconds": 4.458,
            "audio_sample_rate": 32000,
            "audio_channels": 2,
            "has_thumbnail": True,
            "thumbnail_sha256": hashlib.sha256(fake.thumbnail).hexdigest(),
        },
    }


def _recorded_take(studio: Studio, operation_id: str, job_id: str, clip: Path) -> None:
    """A finished take in the journal whose record names no still."""
    _ = studio.journal.reserve(
        operation_id, "d" * 64, {"prompt": "a fox"}, studio.scope
    )
    _ = studio.journal.update(
        operation_id,
        scope=studio.scope,
        state="succeeded",
        result={
            "job_id": job_id,
            "video_path": str(clip),
            "thumbnail_path": None,
            "sha256": hashlib.sha256(b"clip").hexdigest(),
            "size_bytes": 12,
            "width": 768,
            "height": 768,
            "frame_count": 107,
            "fps": 24,
            "seconds": 4.458,
            "audio_sample_rate": 32000,
            "audio_channels": 2,
        },
    )


async def test_a_take_recorded_without_a_still_is_filled_in(tmp_path: Path) -> None:
    """Takes rendered before the API published the still's digest kept none.

    The sweep fetches what the job holds, verifies it the way a render does,
    and amends the record so the gallery stops showing placeholder art.
    """
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        renders = studio.adapter.renders
        renders.mkdir(parents=True, exist_ok=True)
        clip = renders / "job-7.mp4"
        _ = clip.write_bytes(fake.clip)
        _completed_job(fake, "job-7")
        _recorded_take(studio, "op-7", "job-7", clip)

        assert await studio.backfill.run() == 1
        record = studio.journal.status("op-7", studio.scope)
        assert record is not None and record.result is not None
        filled = RenderResult.model_validate(record.result)
        assert filled.thumbnail_path == str(renders / "job-7.jpg")
        assert (renders / "job-7.jpg").read_bytes() == fake.thumbnail
        # Nothing else of the record moved, and a second sweep has no work.
        assert filled.job_id == "job-7" and filled.video_path == str(clip)
        assert await studio.backfill.run() == 0
    finally:
        await studio.api.close()


async def test_the_still_sweep_leaves_alone_what_it_cannot_fill(
    tmp_path: Path,
) -> None:
    """A take whose clip is pruned, and one whose job the API no longer holds,
    are both left exactly as they are rather than failing the sweep."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        renders = studio.adapter.renders
        renders.mkdir(parents=True, exist_ok=True)
        # Its clip was pruned: a still of a take nobody can play is not worth
        # a fetch, and the row's own paths are what the page reads.
        _completed_job(fake, "job-8")
        _recorded_take(studio, "op-8", "job-8", renders / "job-8.mp4")
        # Its job has aged out of the video store.
        gone = renders / "job-9.mp4"
        _ = gone.write_bytes(fake.clip)
        _recorded_take(studio, "op-9", "job-9", gone)

        assert await studio.backfill.run() == 0
        assert not (renders / "job-8.jpg").exists()
        assert not (renders / "job-9.jpg").exists()
        for operation_id in ("op-8", "op-9"):
            record = studio.journal.status(operation_id, studio.scope)
            assert record is not None and record.result is not None
            assert RenderResult.model_validate(record.result).thumbnail_path is None
    finally:
        await studio.api.close()


async def test_a_take_deleted_while_its_still_downloads_keeps_nothing(
    tmp_path: Path,
) -> None:
    """The page is served before the sweep runs, so an operator can delete a
    take while its still is on the way. Nothing of it is left behind."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        renders = studio.adapter.renders
        renders.mkdir(parents=True, exist_ok=True)
        clip = renders / "job-5.mp4"
        _ = clip.write_bytes(fake.clip)
        _completed_job(fake, "job-5")
        _recorded_take(studio, "op-5", "job-5", clip)

        fetch = studio.adapter.fill_thumbnail

        async def delete_midway(job_id: str) -> Path | None:
            # The delete lands while the download is in flight.
            written = await fetch(job_id)
            clip.unlink(missing_ok=True)
            studio.marks.mark_deleted("op-5")
            return written

        studio.adapter.fill_thumbnail = delete_midway  # pyright: ignore[reportAttributeAccessIssue]
        assert await studio.backfill.run() == 0
        assert not (renders / "job-5.jpg").exists()
        record = studio.journal.status("op-5", studio.scope)
        assert record is not None and record.result is not None
        assert RenderResult.model_validate(record.result).thumbnail_path is None

        # A take already marked deleted is not fetched for at all.
        _ = clip.write_bytes(fake.clip)
        studio.adapter.fill_thumbnail = fetch  # pyright: ignore[reportAttributeAccessIssue]
        assert await studio.backfill.run() == 0
        assert not (renders / "job-5.jpg").exists()
    finally:
        await studio.api.close()


async def test_a_take_listing_waits_for_the_first_still_pass(
    tmp_path: Path,
) -> None:
    """The web app hydrates a finished take once, so a listing read before the
    record is amended keeps its placeholder until the operator reloads."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        renders = studio.adapter.renders
        renders.mkdir(parents=True, exist_ok=True)
        clip = renders / "job-4.mp4"
        _ = clip.write_bytes(fake.clip)
        _completed_job(fake, "job-4")
        _recorded_take(studio, "op-4", "job-4", clip)

        await studio.start()
        # The page itself is open at once; only the listing waits.
        assert studio.server.url is not None
        listing = await studio.local("render", {"op": "list"})
        listed = listing.model_dump()
        assert [row["operation_id"] for row in listed["operations"]] == ["op-4"]
        record = studio.journal.status("op-4", studio.scope)
        assert record is not None and record.result is not None
        filled = RenderResult.model_validate(record.result)
        assert filled.thumbnail_path == str(renders / "job-4.jpg")
    finally:
        await studio.stop()


async def test_a_take_whose_job_lost_its_bytes_is_not_retried(
    tmp_path: Path,
) -> None:
    """A job whose artifacts did not survive is still described and still
    declares a still with its digest; only the bytes are gone. That is not an
    API to keep asking, so the take is passed over rather than retried."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        renders = studio.adapter.renders
        renders.mkdir(parents=True, exist_ok=True)
        clip = renders / "job-3.mp4"
        _ = clip.write_bytes(fake.clip)
        _completed_job(fake, "job-3")
        # The shape the fleet showed: described, failed, thumbnail declared.
        fake.jobs["job-3"]["status"] = "failed"
        fake.jobs["job-3"]["error"] = {
            "code": "artifacts_lost",
            "message": "the job's artifacts did not survive an API restart",
        }
        _recorded_take(studio, "op-3", "job-3", clip)

        filled, unreachable = await studio.backfill.sweep()
        assert filled == 0 and unreachable is False
        assert not (renders / "job-3.jpg").exists()
        record = studio.journal.status("op-3", studio.scope)
        assert record is not None and record.result is not None
        assert RenderResult.model_validate(record.result).thumbnail_path is None
    finally:
        await studio.api.close()


async def test_readiness_names_the_clip_bounds(tmp_path: Path) -> None:
    """The report carries the default card's shortest and longest clip."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        report = await studio.readiness()
        assert report.clip_seconds is not None
        assert report.clip_seconds[0] <= report.clip_seconds[1]
    finally:
        await studio.api.close()


async def test_a_take_can_be_kept_from_pruning_and_deleted(tmp_path: Path) -> None:
    """Keeping a take protects it from the journal's pruning; deleting one
    removes its clip and thumbnail and marks it gone, while the record of
    what ran is left alone."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        renders = tmp_path / "renders"
        renders.mkdir(exist_ok=True)
        clip = renders / "job-1.mp4"
        clip.write_bytes(b"mp4")
        (renders / "job-1.jpg").write_bytes(b"jpg")

        reply = await studio.takes_call({"op": "keep", "operation_id": "op-1"})
        marks = TakesReport.model_validate(reply.model_dump())
        assert marks.kept == ("op-1",) and marks.deleted == ()
        assert "op-1" in studio.marks.kept
        # The pruner matches clips by their job id, which is what names a
        # file; an operation with no render yet simply matches nothing.
        assert studio.adapter.kept() == frozenset()

        released = await studio.takes_call({"op": "forget", "operation_id": "op-1"})
        assert not released.kept and studio.adapter.kept() == frozenset()

        # Nothing of this take is in the journal, so nothing is deleted and
        # the call still answers rather than failing the operator's click.
        gone = await studio.takes_call({"op": "delete", "operation_id": "op-1"})
        assert gone.deleted and "op-1" in studio.marks.deleted
        assert clip.exists()

        # The marks are the child's answer to every verb, so a page that
        # has just loaded reads them once and knows what is already gone.
        listed = await studio.takes_call({"op": "list"})
        assert listed.deleted == ("op-1",) and listed.kept == ()
    finally:
        await studio.api.close()


def test_take_marks_survive_a_restart_and_a_broken_file(tmp_path: Path) -> None:
    """The marks are a file beside the renders.

    A damaged one loses marks, never takes.
    """
    from foxlight_video_studio.takes import TakeMarks

    path = tmp_path / "takes.json"
    marks = TakeMarks(path)
    marks.keep("a", "job-a", True)
    marks.mark_deleted("b")
    assert TakeMarks(path).kept == frozenset({"a"})
    assert TakeMarks(path).kept_jobs == frozenset({"job-a"})
    assert TakeMarks(path).deleted == frozenset({"b"})
    # Deleting a kept take stops keeping it.
    marks.keep("c", "job-c", True)
    marks.mark_deleted("c")
    assert TakeMarks(path).kept == frozenset({"a"})
    path.write_text("{not json")
    assert TakeMarks(path).kept == frozenset()


def test_a_full_report_of_marks_fits_one_reply(tmp_path: Path) -> None:
    """Both sets at their bound still fit the wire frame.

    Every verb answers with the whole report, so a report the frame refuses
    would break the calls that shrink it as well as the ones that grow it.
    """
    from foxlight_video_studio.contracts import MARKS_REPORTED
    from foxlight_video_studio.takes import MAX_TRACKED, TakeMarks

    assert MAX_TRACKED == MARKS_REPORTED
    longest = "x" * 128
    report = TakesReport(
        kept=tuple(f"{longest[:-4]}{index:04d}" for index in range(MARKS_REPORTED)),
        deleted=tuple(f"{longest[:-4]}{index:04d}" for index in range(MARKS_REPORTED)),
    )
    encoded = json.dumps(report.model_dump(mode="json"), separators=(",", ":"))
    assert len(encoded.encode()) < 65000

    # A file past the bound keeps its newest marks, which is the half a write
    # would have kept; keeping the oldest would drop them on the next write.
    path = tmp_path / "takes.json"
    _ = path.write_text(
        json.dumps(
            {
                "kept": {
                    f"op-{index}": f"job-{index}" for index in range(MAX_TRACKED + 5)
                },
                "deleted": [f"gone-{index}" for index in range(MAX_TRACKED + 5)],
            }
        )
    )
    marks = TakeMarks(path)
    assert len(marks.kept) == MAX_TRACKED
    assert f"op-{MAX_TRACKED + 4}" in marks.kept and "op-0" not in marks.kept
    assert f"gone-{MAX_TRACKED + 4}" in marks.deleted and "gone-0" not in marks.deleted


def test_a_mark_that_cannot_be_written_is_not_kept_in_memory(tmp_path: Path) -> None:
    """A refused write leaves the marks as they were, and says so.

    The operator is told the keep did not take, so the clip they wanted
    protected is not silently left to the pruner.
    """
    from foxlight_video_studio.takes import TakeMarks

    path = tmp_path / "marks" / "takes.json"
    path.parent.mkdir()
    marks = TakeMarks(path)
    marks.keep("a", "job-a", True)
    # The directory is gone, so the temporary file cannot be written.
    path.unlink()
    path.parent.rmdir()
    with pytest.raises(OSError):
        marks.keep("b", "job-b", True)
    assert marks.kept == frozenset({"a"})
    assert marks.kept_jobs == frozenset({"job-a"})
    with pytest.raises(OSError):
        marks.mark_deleted("a")
    assert marks.kept == frozenset({"a"}) and marks.deleted == frozenset()


async def test_readiness_names_the_qualities_the_card_can_render(
    tmp_path: Path,
) -> None:
    """One control, three settings: the card's adapters cheapest first, then
    its full step schedule, each priced on the host that holds the card."""
    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        report = await studio.readiness()
    finally:
        await studio.api.close()
    # Every H3 card carries its own settings, because a reference switches
    # the card the planner picks.
    assert {quality.model for quality in report.qualities} == {H3, REF}
    # The reference card's adapter is restricted to its own mode, so it is
    # asked about that mode rather than the default one.
    reference = [quality for quality in report.qualities if quality.model == REF]
    assert [quality.name for quality in reference] == ["draft", "best"]
    assert reference[0].adapter == "turbo_ref2v_4step"
    default = [quality for quality in report.qualities if quality.model == H3]
    assert [quality.name for quality in default] == ["draft", "standard", "best"]
    draft, standard, best = default
    # Cheapest first, and the full schedule takes no adapter.
    assert draft.steps < standard.steps < best.steps
    assert draft.adapter is not None and standard.adapter is not None
    assert best.adapter is None
    # A preset reads what it is, not a verdict on how good it looks.
    assert [quality.title for quality in default] == [
        f"Turbo {draft.steps}",
        f"Turbo {standard.steps}",
        f"Full {best.steps}",
    ]
    # No render has finished on this host, so nothing is priced yet.
    assert all(quality.estimated_seconds is None for quality in default)
    assert "steps" in draft.note


def test_quality_options_offer_the_full_schedule_without_adapters() -> None:
    """A card with no usable adapter still offers one honest setting."""
    from foxlight_video_studio.planning import quality_options

    card: dict[str, Any] = CATALOG[1]
    video: dict[str, Any] = card["video"]
    model = VideoModel.model_validate({**card, "video": {**video, "adapters": []}})
    options = quality_options(model, None)
    assert [option.name for option in options] == ["best"]
    assert options[0].model == model.id
    assert options[0].adapter is None
    assert options[0].steps == model.video.default_steps


def test_quality_options_price_nothing_before_the_host_renders() -> None:
    """A host that has finished no render of the card gets no estimate."""
    from foxlight_video_studio.planning import quality_options

    options = quality_options(_models()[0], None)
    assert options and all(option.estimated_seconds is None for option in options)


def test_a_quality_note_fits_however_the_card_names_its_adapter() -> None:
    """A long adapter name must not fail the whole readiness reply."""
    from foxlight_video_studio.planning import quality_options

    card: dict[str, Any] = CATALOG[1]
    video: dict[str, Any] = card["video"]
    long_name = "turbo_" + "x" * 120
    adapters = [{"name": long_name, "modes": ["t2va"], "steps": 4}]
    model = VideoModel.model_validate(
        {**card, "video": {**video, "adapters": adapters}}
    )
    options = quality_options(model, None)
    assert all(len(option.note) <= 64 for option in options)
    assert options[0].note.endswith("…")


async def test_readiness_carries_the_engine_tier_of_every_h3_card(
    tmp_path: Path,
) -> None:
    """The engine tier unfolds the preset of whichever card the shot is on,
    so every H3 card reports its steps, canvas rules, clip grid and adapters;
    none is priced before its host has rendered it."""
    from foxlight_video_studio.planning import DRAFT_SHORT_EDGE

    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    try:
        report = await studio.readiness()
    finally:
        await studio.api.close()
    engines = {engine.model: engine for engine in report.engines}
    assert set(engines) == {H3, REF}
    default = engines[H3]
    card = next(model for model in _models() if model.id == H3)
    assert default.default_steps == card.video.default_steps
    assert default.canvas_multiple == card.video.canvas_multiple
    assert default.trained_short_edge == (card.video.default_short_edge or 768)
    assert default.draft_short_edge == min(default.trained_short_edge, DRAFT_SHORT_EDGE)
    assert default.draft_short_edge % default.canvas_multiple == 0
    assert default.max_pixels == card.video.max_pixels
    assert [adapter.name for adapter in default.adapters] == [
        adapter.name for adapter in card.video.adapters
    ]
    # The clip's frame grid is the planner's, so the editor prices the same
    # frame count the plan renders.
    assert (default.fps, default.frame_grid_multiple, default.frame_grid_offset) == (
        card.video.fps,
        card.video.frame_grid_multiple,
        card.video.frame_grid_offset,
    )
    assert default.speed is None and engines[REF].speed is None


def test_the_draft_canvas_never_exceeds_the_trained_one() -> None:
    """A card trained below the studio's draft edge offers no cheaper canvas,
    and a draft edge always lands on the card's canvas multiple."""
    from foxlight_video_studio.planning import card_engine

    card: dict[str, Any] = CATALOG[1]
    video: dict[str, Any] = card["video"]
    small = VideoModel.model_validate(
        {**card, "video": {**video, "default_short_edge": 384, "canvas_multiple": 64}}
    )
    engine = card_engine(small, None)
    assert engine.draft_short_edge == 384
    assert engine.speed is None
    odd = VideoModel.model_validate(
        {**card, "video": {**video, "default_short_edge": 768, "canvas_multiple": 100}}
    )
    assert card_engine(odd, None).draft_short_edge == 400


# --- The page's reach --------------------------------------------------------


def test_reach_prefers_the_tailnet_then_the_lan_and_never_loopback() -> None:
    from foxlight_video_studio.reach import choose_advertised

    fabric = ["127.0.0.1", "::1", "169.254.47.226", "192.168.5.7", "100.101.1.2"]
    assert choose_advertised(fabric) == "100.101.1.2"
    assert (
        choose_advertised(["127.0.0.1", "fe80::1%en0", "192.168.5.7"]) == "192.168.5.7"
    )
    # A container bridge ranks below a real LAN whatever the interface order.
    assert choose_advertised(["172.17.0.1", "10.4.0.9"]) == "10.4.0.9"
    assert choose_advertised(["172.17.0.1"]) == "172.17.0.1"
    # Loopback, link-local, IPv6, public and junk never make a link.
    assert (
        choose_advertised(["127.0.0.1", "169.254.3.178", "fd7a::1", "8.8.8.8", "x"])
        is None
    )
    assert choose_advertised([]) is None


def test_page_reach_setting_is_a_mode_or_a_host() -> None:
    assert StudioSettings(page_reach="loopback").page_reach == "loopback"
    assert (
        StudioSettings(page_reach="kite3.tail.ts.net").page_reach == "kite3.tail.ts.net"
    )
    assert StudioSettings(page_reach="100.101.1.2").page_reach == "100.101.1.2"
    for wrong in (
        "",
        "-kite3",
        "kite3-",
        "http://kite3",
        "kite3:52415",
        "a b",
        "[::1]",
    ):
        with pytest.raises(ValidationError):
            StudioSettings(page_reach=wrong)


async def _linked(studio: Studio) -> str:
    """The page's link once the child has a host to name, within a second."""
    for _ in range(100):
        url = studio.server.url
        if url is not None:
            return url
        await asyncio.sleep(0.01)
    raise AssertionError("the page never got a link")


async def test_fabric_reach_names_the_hosts_tailnet_address(tmp_path: Path) -> None:
    """Under `fabric` the page binds every interface and links the address
    Skulk reports for the capability host; the surface waits for it."""
    studio = _studio(tmp_path, FakeChat(), reach="fabric")
    await studio.start()
    try:
        url = await _linked(studio)
        port = int(url.split(":")[2].split("/")[0])
        assert url == f"http://100.101.1.2:{port}/s/{studio.server.token}/"
        surface = studio.surfaces()[0]
        assert surface.ready is True and surface.url == url
        # Bound on every interface, so loopback serves the same page, and
        # the page's own origin is the linked host at that port.
        local = f"http://127.0.0.1:{port}/s/{studio.server.token}/"
        async with httpx.AsyncClient() as browser:
            assert (await browser.get(local)).status_code == 200
            for origin in (f"http://100.101.1.2:{port}", f"http://127.0.0.1:{port}"):
                fine = await browser.post(
                    local + "api/readiness",
                    json={},
                    headers={"Origin": origin, "Sec-Fetch-Site": "same-origin"},
                )
                assert fine.status_code == 200, origin
            evil = await browser.post(
                local + "api/readiness",
                json={},
                headers={"Origin": f"http://192.168.5.7:{port}"},
            )
            assert evil.status_code == 403
    finally:
        await studio.stop()
    assert studio.server.url is None


async def test_fabric_reach_waits_for_skulk_to_report_an_address(
    tmp_path: Path,
) -> None:
    """No address yet means no link and a surface that is not ready, and the
    child keeps asking Skulk until one appears."""
    fake = FakeChat()
    network: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/state":
            return httpx.Response(200, json={**_state(True), "nodeNetwork": network})
        return fake.handler(request)

    studio = Studio(
        _startup(tmp_path, reach="fabric"),
        tmp_path / "data",
        SkulkApi(
            "http://skulk.test",
            httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://skulk.test"
            ),
        ),
    )
    studio.reach_retry_seconds = 0.02
    studio.reach_refresh_seconds = 0.02
    await studio.start()
    try:
        await asyncio.sleep(0.1)
        assert studio.server.url is None
        surface = studio.surfaces()[0]
        assert surface.ready is False and surface.url is None
        # The fleet can still render: the page's link is not a readiness reason.
        assert (await studio.readiness()).ready is True
        network["transport"] = {
            "interfaces": [{"name": "en0", "ipAddress": "192.168.5.7"}]
        }
        url = await _linked(studio)
        assert url.startswith("http://192.168.5.7:")
        # The tailnet came up after Skulk listed the LAN: the better address
        # replaces the link on the next look, and an unanswerable Skulk
        # leaves the link alone rather than dropping it.
        network["transport"]["interfaces"].append(
            {"name": "utun2", "ipAddress": "100.101.1.2"}
        )
        for _ in range(100):
            if (studio.server.url or "").startswith("http://100.101.1.2:"):
                break
            await asyncio.sleep(0.01)
        assert (studio.server.url or "").startswith("http://100.101.1.2:")
        network.clear()
        await asyncio.sleep(0.1)
        assert (studio.server.url or "").startswith("http://100.101.1.2:")
    finally:
        await studio.stop()


async def test_explicit_reach_names_the_host_as_given(tmp_path: Path) -> None:
    """A host name in the setting is linked as given and serves every interface."""
    studio = _studio(tmp_path, FakeChat(), reach="localhost")
    await studio.start()
    try:
        url = await _linked(studio)
        assert url.startswith("http://localhost:")
        port = int(url.split(":")[2].split("/")[0])
        async with httpx.AsyncClient() as browser:
            assert (await browser.get(url)).status_code == 200
            fine = await browser.post(
                url + "api/readiness",
                json={},
                headers={
                    "Origin": f"http://localhost:{port}",
                    "Sec-Fetch-Site": "same-origin",
                },
            )
            assert fine.status_code == 200
    finally:
        await studio.stop()


async def test_a_serve_address_puts_the_page_on_the_tailnet(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """With a serve address the page listens on loopback and that address,
    links the address once it binds, and admits only the callers the SDK does.

    The test machine holds no tailnet address, so IPv6 loopback stands in for
    it once the third bind attempt finds "Tailscale" up.
    """
    from skulk_capability_sdk.serving import peer_allowed

    studio = _studio(tmp_path, FakeChat(), reach="fabric", serve_host="100.70.1.2")
    studio.reach_retry_seconds = 0.01
    attempts: list[str] = []
    listen = studio.server.listen

    def up_on_the_third_try(host: str) -> bool:
        attempts.append(host)
        return len(attempts) >= 3 and listen("::1")

    monkeypatch.setattr(studio.server, "listen", up_on_the_third_try)
    await studio.start()
    try:
        # Before the address binds, the page serves and links loopback.
        assert (await _linked(studio)).startswith("http://127.0.0.1:")
        for _ in range(300):
            if (studio.server.url or "").startswith("http://100.70.1.2:"):
                break
            await asyncio.sleep(0.01)
        url = studio.server.url
        assert url is not None and url.startswith("http://100.70.1.2:")
        assert attempts[:3] == ["100.70.1.2"] * 3
        assert studio.surfaces()[0].url == url
        assert studio.server.admit is peer_allowed
        port = int(url.split(":")[2].split("/")[0])
        page = f"http://[::1]:{port}/s/{studio.server.token}/"
        async with httpx.AsyncClient() as browser:
            assert (await browser.get(page)).status_code == 200
            fine = await browser.post(
                page + "api/readiness",
                json={},
                headers={
                    "Origin": f"http://100.70.1.2:{port}",
                    "Sec-Fetch-Site": "same-origin",
                },
            )
            assert fine.status_code == 200
    finally:
        await studio.stop()
    assert studio.server.url is None


async def test_the_page_refuses_a_caller_it_is_not_served_to(tmp_path: Path) -> None:
    """The caller check runs before any route, the ticket included."""
    studio = _studio(tmp_path, FakeChat(), reach="loopback")
    await studio.start()
    try:
        url = await _page(studio)
        studio.server.admit = lambda address: address != "127.0.0.1"
        async with httpx.AsyncClient() as browser:
            refused = await browser.get(url)
            assert refused.status_code == 403
            assert "tailnet" in refused.json()["error"]
            wrong_ticket = await browser.get(url.rsplit("/s/", 1)[0] + "/s/nope/")
            assert wrong_ticket.status_code == 403
    finally:
        await studio.stop()


async def test_loopback_reach_keeps_the_page_on_the_host(tmp_path: Path) -> None:
    studio = _studio(tmp_path, FakeChat(), reach="loopback")
    await studio.start()
    try:
        url = await _page(studio)
        assert url.startswith("http://127.0.0.1:")
        assert studio.surfaces()[0].ready is True
    finally:
        await studio.stop()


async def test_uploaded_paths_are_retrievable_as_verified_json(tmp_path: Path) -> None:
    """Path media retains authenticated byte access and rejects arbitrary JSON."""
    from tests.test_motion_data import encoded

    studio = _studio(tmp_path, FakeChat())
    await studio.start()
    try:
        url = await _page(studio)
        raw = encoded()
        digest = hashlib.sha256(raw).hexdigest()
        async with httpx.AsyncClient() as browser:
            uploaded = await browser.put(url + "api/assets/upload", content=raw)
            assert uploaded.status_code == 200
            record = uploaded.json()["assets"][0]
            assert (record["kind"], record["media_type"]) == (
                "data",
                "application/json",
            )
            retrieved = await browser.get(url + "media/assets/" + digest)
            assert retrieved.status_code == 200
            assert retrieved.content == raw
            assert retrieved.headers["content-type"] == "application/json"
            assert retrieved.headers["x-content-type-options"] == "nosniff"
            refused = await browser.put(
                url + "api/assets/upload", content=b'{"execute":"anything"}'
            )
            assert refused.status_code == 409
            listed = await browser.post(url + "api/assets", json={"op": "list"})
            assert listed.json()["count"] == 1
    finally:
        await studio.stop()


async def test_later_default_and_selected_models_keep_their_controls(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Reproduce the eleven-card fleet that hid Motion and Union behind eight rows."""
    from skulk_capability_sdk.contracts import MAX_FRAME_BYTES, Result, canonical

    from tests.test_motion import motion_model
    from tests.test_union import placement, union_model

    _, motion, build = await motion_model()
    motion = motion.model_copy(
        update={"id": "Lightricks/LTX-2.5-distilled-motion-comfy-int8"}
    )
    union = (await union_model()).model_copy(
        update={"id": "Lightricks/LTX-2.5-distilled-union-comfy-int8"}
    )
    first = _models()[0]
    models = [first.model_copy(update={"id": first.id + str(i)}) for i in range(9)]
    models.extend([motion, union])
    nodes, placed = placement(motion, build)

    async def catalog() -> tuple[list[VideoModel], list[FleetNode], list[PlacedModel]]:
        return models, nodes, placed

    fake = FakeSkulk()
    studio = _studio(tmp_path, fake)
    monkeypatch.setattr(studio.api, "catalog_and_fleet", catalog)
    try:
        legacy = await studio.local("readiness", {})
        legacy_data = json.loads(legacy.model_dump_json())
        assert legacy_data["default_model"] == motion.id
        assert next(v for v in legacy_data["engines"] if v["model"] == motion.id)[
            "motion_tracks"
        ]
        selected = await studio.local("readiness", {"model": union.id})
        data = json.loads(selected.model_dump_json())
        assert len(data["engines"]) == 8 and len(data["video_models"]) == 11
        assert data["engines"][0]["model"] == union.id
        assert data["engines"][0]["family"] == "ltx-2.5"
        assert data["engines"][0]["union_control"]
        assert next(v for v in data["engines"] if v["model"] == motion.id)[
            "motion_tracks"
        ]
        reply = await studio.invoke(_invoke(READINESS_ID, {"model": union.id}))
        assert reply.error is None and reply.payload is not None
        assert json.loads(json.dumps(reply.payload))["engines"][0]["model"] == union.id
        assert (
            len(canonical(Result(call_id="readiness-test", payload=data, error=None)))
            < MAX_FRAME_BYTES
        )
        later_h3 = models[8]
        selected_h3 = await studio.readiness(later_h3.id)
        assert selected_h3.engines[0].model == later_h3.id
        assert len(selected_h3.qualities) == 16
        assert all(item.model == later_h3.id for item in selected_h3.qualities[:3])
        assert not fake.created
    finally:
        await studio.api.close()
