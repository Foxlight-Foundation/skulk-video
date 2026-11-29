"""LTX evidence fails closed on changed settings, inputs or ambiguous submissions."""

import asyncio
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from typing import Literal, cast

import pytest
from pydantic import JsonValue
from skulk.shared.types.video import VideoGenerationTaskParams, VideoReferenceSpec

from foxlight_video_studio.skulk_api import (
    ApiError,
    FleetNode,
    Job,
    JobEngine,
    JobOutput,
    JobStats,
    PlacedModel,
    SubmissionRejected,
    VideoExecution,
    VideoModel,
)
from tests.test_ltx import ltx_model, placement
from tools import qualify, qualify_ltx
from tools.qualify_ltx import Snapshot, run_profile

CONTENT = b"the fake API's encoded output, not decoded-media evidence"
DIGEST = hashlib.sha256(CONTENT).hexdigest()
IMAGES = (
    Snapshot(
        "first.png",
        b"first image fixture",
        hashlib.sha256(b"first image fixture").hexdigest(),
    ),
    Snapshot(
        "last.png",
        b"last image fixture",
        hashlib.sha256(b"last image fixture").hexdigest(),
    ),
)


class Api:
    """Inject deterministic HTTP outcomes while serializing real pinned Core tasks."""

    def __init__(self, model: VideoModel, *, backend: str = "mlx_video-metal") -> None:
        self.model = model
        self.backend = backend
        self.requests: list[dict[str, JsonValue]] = []
        self.parts: list[list[tuple[str, tuple[str, bytes]]]] = []
        self.cancellations: list[str] = []
        self.ready = True
        self.pending = False
        self.failure: Literal["refused", "ambiguous", "cancelled", "blocked"] | None = (
            None
        )
        self.changed_identity = False
        self.missing_evidence = False
        self.missing_inputs = False
        self.wrong_frames = False
        self.missing_node = False

    async def catalog_and_fleet(
        self,
    ) -> tuple[list[VideoModel], list[FleetNode], list[PlacedModel]]:
        """Expose ready unqualified hardware without a device allowlist."""
        nodes, placed = placement(self.model)
        return (
            [self.model],
            []
            if self.missing_node
            else [nodes[0].model_copy(update={"backends": [self.backend]})],
            [placed[0].model_copy(update={"backend": self.backend})]
            if self.ready
            else [],
        )

    async def create_video(
        self, fields: dict[str, JsonValue], files: list[tuple[str, tuple[str, bytes]]]
    ) -> Job:
        """Retain the one submission even when its acknowledgement is lost."""
        self.requests.append(fields.copy())
        self.parts.append(files.copy())
        if self.failure == "refused":
            raise SubmissionRejected("definitively refused")
        if self.failure == "ambiguous":
            raise ApiError("reply lost after possible acceptance")
        return await self.video(str(len(self.requests)))

    async def video(self, job_id: str) -> Job:
        """Return independently fixed observed settings rather than request echoes."""
        return Job(
            id=job_id,
            model=self.model.id,
            status="running" if self.pending else "completed",
            output=JobOutput(
                sha256=DIGEST,
                size_bytes=len(CONTENT),
                width=512,
                height=512,
                frame_count=48 if self.wrong_frames else 49,
                fps=24.0,
                seconds=49 / 24,
                audio_sample_rate=48000,
                audio_channels=2,
            ),
            stats=JobStats(
                steps=11,
                seconds_per_step=0.0,
                total_generation_time=0.0,
                engine=JobEngine(
                    pipeline="distilled_two_stage",
                    decoder="convolutional",
                    width=512,
                    height=512,
                    frame_count=49,
                    steps=11,
                    seed=7,
                ),
            ),
        )

    async def video_execution(self, job_id: str) -> VideoExecution | None:
        """Serialize nested references through Core's real camel-case wire model."""
        if self.failure == "cancelled":
            raise asyncio.CancelledError
        if self.failure == "blocked":
            await asyncio.sleep(30)
        if self.missing_evidence:
            return None
        position = int(job_id) - 1
        payload = self.requests[position].copy()
        times = list(cast("list[float]", payload.pop("keyframe_at", [])))
        references: list[VideoReferenceSpec] = []
        for slot, (field, (name, content)) in enumerate(self.parts[position]):
            role = "first_frame" if field == "input_reference" else field
            references.append(
                VideoReferenceSpec.model_validate(
                    {
                        "slot": slot,
                        "kind": "image",
                        "role": role,
                        "media_type": "image/png",
                        "filename": name,
                        "sha256": hashlib.sha256(content).hexdigest(),
                        "size_bytes": len(content),
                        "at_seconds": times.pop(0) if role == "keyframe" else None,
                    }
                )
            )
        params = VideoGenerationTaskParams.model_validate(
            {
                **payload,
                "references": tuple(references),
                "total_input_chunks": len(references),
                "reference_bytes": sum(
                    reference.size_bytes for reference in references
                ),
            }
        )
        parameters = json.loads(params.model_dump_json(by_alias=True))
        if self.missing_inputs:
            parameters["references"] = []
        return VideoExecution(
            identity=("b" if self.changed_identity else "a") * 64,
            host_key="unqualified-install",
            host="Previously untested GPU",
            model=self.model.id,
            parameters=parameters,
        )

    async def cancel_video(self, job_id: str) -> None:
        """Record cancellation requests without inventing terminal proof."""
        self.cancellations.append(job_id)

    async def download(
        self,
        job_id: str,
        variant: str,
        target: Path,
        expected_sha256: str | None = None,
    ) -> tuple[str, int]:
        """Write the deterministic fake output for evidence-collection tests."""
        assert variant == "video" and expected_sha256 == DIGEST
        target.write_bytes(CONTENT)
        return DIGEST, len(CONTENT)


def test_offline_cli_preserves_the_h3_anchor_and_declares_scope(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """LTX planning is a separate command and never applies the H3 anchor/grid."""
    assert qualify.main(["ltx-plan", "--model", "owner/selected"]) == 0
    plan = json.loads(capsys.readouterr().out)
    assert plan["frames"] == 49 and plan["sampling_stage_steps"] == [8, 3]
    assert [case["name"] for case in plan["cases"]] == [
        "text",
        "repeat",
        "first-frame",
        "first-last-frame",
        "timed-keyframe",
    ]
    assert qualify.PLAN_VERSION == "A0-v1"
    completed = subprocess.run(
        [sys.executable, "tools/qualify.py", "ltx-plan", "--model", "owner/selected"],
        cwd=qualify_ltx.ROOT,
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    )
    assert json.loads(completed.stdout) == plan


@pytest.mark.parametrize(
    ("card", "backend"),
    [
        ("dgrauet--LTX-2.5-distilled-mlx-q4.toml", "mlx_video-metal"),
        ("Lightricks--LTX-2.5-distilled-comfy-int8.toml", "comfy-cuda"),
    ],
)
async def test_all_five_cases_bind_real_task_inputs_and_retain_partial_scope(
    card: str,
    backend: str,
    tmp_path: Path,
) -> None:
    """A complete API/integrity report records cache reuse and unevaluated quality."""
    api = Api(await ltx_model(card), backend=backend)
    report = await run_profile(api, api.model.id, tmp_path, "baseline", IMAGES)
    stored = json.loads(report.read_text())
    assert stored["api_integrity_pass"] is True
    assert len(stored["completed_cases"]) == 5
    assert "decoded_media" in stored["not_evaluated"]
    assert "whole_host_peak_memory" in stored["not_evaluated"]
    assert (report.parent / "input-0.png").read_bytes() == IMAGES[0].content
    assert (report.parent / "input-1.png").read_bytes() == IMAGES[1].content
    assert api.requests[0] == api.requests[1]
    assert api.requests[0]["steps"] == 8
    assert not (
        {"lora", "sampler", "scheduler", "video_shift", "audio_shift"}
        & api.requests[0].keys()
    )
    assert api.requests[4]["keyframe_at"] == [1.0]
    assert [field for field, _content in api.parts[4]] == [
        "input_reference",
        "keyframe",
    ]
    timed = json.loads((report.parent / "timed-keyframe.json").read_text())
    assert timed["cache_reuse"] is True
    assert (
        timed["execution"]["parameters"]["references"][1]["sha256"] == IMAGES[1].sha256
    )
    assert timed["execution"]["parameters"]["references"][1]["atSeconds"] == 1.0
    assert api.cancellations == []
    with pytest.raises(FileExistsError):
        await run_profile(api, api.model.id, tmp_path, "baseline", IMAGES)
    assert len(api.requests) == 5


@pytest.mark.parametrize("failure", ["missing_node", "unknown_backend"])
async def test_unroutable_ready_capacity_refuses_before_evidence_or_submission(
    failure: str,
    tmp_path: Path,
) -> None:
    """A ready identity cannot substitute for a host Studio can actually route to."""
    api = Api(await ltx_model())
    if failure == "missing_node":
        api.missing_node = True
    else:
        api.backend = "future-video-gpu"
    with pytest.raises(ValueError, match="must resolve a render host"):
        await run_profile(api, api.model.id, tmp_path, "unroutable", IMAGES)
    assert not (tmp_path / "unroutable").exists()
    assert api.requests == []
    assert api.parts == []
    assert api.cancellations == []


@pytest.mark.parametrize(
    "failure",
    ["changed_identity", "missing_evidence", "missing_inputs", "wrong_frames"],
)
async def test_changed_or_missing_observations_cannot_pass(
    failure: str,
    tmp_path: Path,
) -> None:
    """Retain downloaded evidence but stop before any later case after a mismatch."""
    api = Api(await ltx_model())
    setattr(api, failure, True)
    with pytest.raises(ValueError):
        await run_profile(api, api.model.id, tmp_path, failure, IMAGES)
    directory = tmp_path / failure
    assert (
        json.loads((directory / "report.json").read_text())["api_integrity_pass"]
        is False
    )
    failing = "first-frame" if failure == "missing_inputs" else "text"
    record = json.loads((directory / f"{failing}.json").read_text())
    assert record["status"] == "mismatch"
    assert record["mismatches"]
    assert (directory / f"{failing}.mp4").read_bytes() == CONTENT
    assert len(api.requests) == (3 if failure == "missing_inputs" else 1)


@pytest.mark.parametrize(
    ("failure", "status"),
    [("refused", "submission_refused"), ("ambiguous", "submission_unknown")],
)
async def test_create_uncertainty_is_retained_without_retry(
    failure: Literal["refused", "ambiguous"],
    status: str,
    tmp_path: Path,
) -> None:
    """A lost acknowledgement never turns into a second accepted render."""
    api = Api(await ltx_model())
    api.failure = failure
    with pytest.raises(ApiError):
        await run_profile(api, api.model.id, tmp_path, failure, IMAGES)
    record = json.loads((tmp_path / failure / "text.json").read_text())
    assert record["status"] == status
    assert "job_id" not in record
    assert len(api.requests) == 1
    assert api.cancellations == []


@pytest.mark.parametrize("interruption", ["deadline", "cancelled"])
async def test_interruption_requests_cancellation_of_the_known_job(
    interruption: str,
    tmp_path: Path,
) -> None:
    """Keep the known id and request cancellation without claiming terminal success."""
    api = Api(await ltx_model())
    api.pending = True
    api.failure = "cancelled" if interruption == "cancelled" else None
    ticks = iter(range(100))
    with pytest.raises(
        TimeoutError if interruption == "deadline" else asyncio.CancelledError
    ):
        await run_profile(
            api,
            api.model.id,
            tmp_path,
            interruption,
            IMAGES,
            deadline_seconds=0.5,
            clock=lambda: float(next(ticks)),
        )
    record = json.loads((tmp_path / interruption / "text.json").read_text())
    assert record["job_id"] == "1"
    assert record["cancellation_requested"] is True
    assert record["api_integrity_pass"] is False
    assert api.cancellations == ["1"]
    assert len(api.requests) == 1


async def test_missing_capacity_or_unsafe_output_does_not_submit(
    tmp_path: Path,
) -> None:
    """The tool neither mounts models nor permits evidence inside its checkout."""
    api = Api(await ltx_model())
    api.ready = False
    with pytest.raises(ValueError, match="ready single-host"):
        await run_profile(api, api.model.id, tmp_path, "missing", IMAGES)
    assert not (tmp_path / "missing").exists()
    with pytest.raises(ValueError, match="outside the checkout"):
        await run_profile(api, api.model.id, qualify_ltx.ROOT, "unsafe", IMAGES)
    assert api.requests == []


async def test_dev_checkpoint_cannot_be_mistaken_for_distilled(tmp_path: Path) -> None:
    """The fixed eight-step profile never substitutes the dev training variant."""
    api = Api(await ltx_model("Lightricks--LTX-2.5-dev-comfy-int8.toml"))
    with pytest.raises(ValueError, match="distilled card"):
        await run_profile(api, api.model.id, tmp_path, "wrong-variant", IMAGES)
    assert api.requests == []


def test_snapshots_cannot_lie_about_bytes_or_exceed_the_bound(tmp_path: Path) -> None:
    """Snapshot digests bind the uploaded bytes, including for library callers."""
    with pytest.raises(ValueError, match="digest"):
        Snapshot("input.png", b"input", "0" * 64)
    path = tmp_path / "large.png"
    with path.open("wb") as handle:
        handle.truncate(qualify_ltx.MAX_IMAGE_BYTES + 1)
    with pytest.raises(ValueError, match="16 MiB"):
        qualify_ltx.snapshot(path)


async def test_wall_deadline_also_cancels_a_blocked_api_read(tmp_path: Path) -> None:
    """A stalled observation cannot outlive the per-case wall deadline."""
    api = Api(await ltx_model())
    api.pending = True
    api.failure = "blocked"
    with pytest.raises(TimeoutError):
        await run_profile(
            api, api.model.id, tmp_path, "stalled", IMAGES, deadline_seconds=0.01
        )
    assert api.cancellations == ["1"]
    record = json.loads((tmp_path / "stalled" / "text.json").read_text())
    assert record["cancellation_requested"] is True
    assert record["api_integrity_pass"] is False
