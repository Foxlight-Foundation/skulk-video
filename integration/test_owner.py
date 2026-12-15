"""The Video Studio child under the isolated owner, driven by the pinned core.

Proves: the publisher command builds and signs the studio release from this
source tree, the installer verifies and enables it under the owner root,
the packaged studio child never imports Skulk, the owner discovers
its six descriptors, readiness and planning answer over a real loopback
Skulk-shaped API, a render runs as a durable operation (start, progress,
completion with the clip fetched into the child's root), a second start with
the same input is the same operation, and the owner shuts down cleanly.

Capability-author reading guide: the application normally imports only
``skulk_capability_sdk`` and uses Skulk HTTP. This test imports core and host
tooling to prove that boundary from outside. Temporary signing keys/trust,
fake native bindings and media responses are harness fixtures, not production
installation instructions or evidence of H3 quality. Follow the publisher
helper and final test to see source -> signed archive -> activation -> owner
-> child -> descriptor call.
"""

import asyncio
import hashlib
import json
import os
import subprocess
import sys
import time
import tomllib
import zipfile
from collections.abc import AsyncIterator
from dataclasses import replace
from pathlib import Path
from typing import Any, cast

import httpx
import pytest
from aiohttp import web
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from skulk.extensions import (
    CapabilityCall,
    CapabilityDescriptor,
    LoadedExtensions,
    descriptor_revision,
)
from skulk.extensions.managed import ManagedConnection, ManagedOwner
from skulk.extensions.runtime_install import RuntimeInstaller
from skulk.extensions.runtime_integrity import runtime_interpreter
from skulk.extensions.runtime_selection import RuntimeSelector
from skulk.extensions.runtime_service import RuntimeService
from skulk.shared.types.common import NodeId
from skulk_capability_nodes.configuration import Settings, schema_digest
from skulk_capability_nodes.contracts import Manifest
from skulk_capability_nodes.management import DescribeExtendedRequest, request
from skulk_capability_nodes.owner import OwnerSettings
from skulk_capability_nodes.release_install import atomic_private
from skulk_capability_nodes.releases import (
    RELEASE_METADATA_MAX_BYTES,
    PublisherTrust,
)
from skulk_capability_nodes.storage import (
    executable_digest,
    read_private,
    secure_directory,
)
from skulk_capability_tools.runtime_release import SignedRuntimeRelease

from foxlight_video_studio.contracts import (
    ASSETS_ID,
    BUNDLE_ID,
    PLAN_ID,
    READINESS_ID,
    REFINE_ID,
    RENDER_ID,
    TAKES_ID,
    TITLE,
    StudioSettings,
    build_manifest,
)
from foxlight_video_studio.guides import BASE_GUIDE_SHA256
from integration.host_fixture import context

H3 = "Comfy-Org/MiniMax-H3-FL2VA-comfy-int8"
CHAT = "mlx-community/chat-4bit"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
REFINED = (
    "integrated_multimodal_description: [Shot 1] Live-action, cinematic, a fox "
    "crosses fresh snow.\n\noverall_soundscape: Wind and crunching snow.\n\n"
    "non_diegetic_music: N/A"
)
CLIP = b"\x00\x00\x00\x18ftypisom" + b"\x01" * 128
THUMBNAIL = b"\xff\xd8\xff" + b"\x02" * 32


def _catalog() -> list[dict[str, Any]]:
    return [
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
                "audio_output": True,
                "default_steps": 20,
                "adapters": [
                    {"name": "turbo_fl2v_8step", "modes": ["t2va", "fl2va"], "steps": 8}
                ],
            },
            "license": {
                "name": "MiniMax H3 Community License Agreement",
                "display_name": "MiniMax H3",
            },
        }
    ]


class FakeSkulkApi:
    """A loopback `/v1/models`, `/state`, and `/v1/videos` the child can reach."""

    def __init__(self) -> None:
        self.jobs: dict[str, dict[str, Any]] = {}
        self.created = 0
        self.polls = 0
        self.app = web.Application()
        self.app.router.add_get("/v1/models", self.models)
        self.app.router.add_get("/state", self.state)
        self.app.router.add_post("/v1/videos", self.create)
        self.app.router.add_get("/v1/videos/{job_id}", self.poll)
        self.app.router.add_get("/v1/videos/{job_id}/content", self.content)
        self.app.router.add_post("/v1/videos/{job_id}/cancel", self.cancel)
        self.app.router.add_post("/v1/chat/completions", self.chat)
        self.chat_requests: list[dict[str, Any]] = []

    async def models(self, request: web.Request) -> web.Response:
        return web.json_response(
            {
                "object": "list",
                "data": [*_catalog(), {"id": CHAT, "tasks": ["TextGeneration"]}],
            }
        )

    async def chat(self, request: web.Request) -> web.Response:
        body = await request.json()
        self.chat_requests.append(body)
        return web.json_response(
            {
                "id": "chatcmpl-1",
                "object": "chat.completion",
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": REFINED},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": 8000, "completion_tokens": 80},
            }
        )

    async def state(self, request: web.Request) -> web.Response:
        return web.json_response(
            {
                "nodeIdentities": {"n-render": {"friendlyName": "render-host"}},
                "nodeResources": {"n-render": {"backends": ["comfy", "comfy-cuda"]}},
                "instances": {
                    "i": {
                        "MlxRingInstance": {
                            "instanceId": "i",
                            "systemRole": None,
                            "shardAssignments": {
                                "modelId": H3,
                                "nodeToRunner": {"n-render": "r"},
                                "runnerToShard": {},
                            },
                        }
                    },
                    "c": {
                        "MlxRingInstance": {
                            "instanceId": "c",
                            "systemRole": None,
                            "shardAssignments": {
                                "modelId": CHAT,
                                "nodeToRunner": {"n-render": "rc"},
                                "runnerToShard": {},
                            },
                        }
                    },
                },
                "runners": {"r": {"RunnerReady": {}}, "rc": {"RunnerReady": {}}},
            }
        )

    async def create(self, request: web.Request) -> web.Response:
        self.created += 1
        job_id = f"job-{self.created}"
        self.jobs[job_id] = {
            "id": job_id,
            "object": "video",
            "status": "queued",
            "progress": 0,
        }
        return web.json_response(self.jobs[job_id])

    async def poll(self, request: web.Request) -> web.Response:
        job = self.jobs.get(request.match_info["job_id"])
        if job is None:
            return web.json_response({"error": "unknown"}, status=404)
        if job["status"] != "completed":
            self.polls += 1
            if self.polls >= 2:
                job.update(
                    status="completed",
                    progress=100,
                    output={
                        "sha256": hashlib.sha256(CLIP).hexdigest(),
                        "size_bytes": len(CLIP),
                        "width": 768,
                        "height": 768,
                        "frame_count": 107,
                        "fps": 24,
                        "seconds": 4.458,
                        "audio_sample_rate": 32000,
                        "audio_channels": 2,
                        "has_thumbnail": True,
                        "thumbnail_sha256": hashlib.sha256(THUMBNAIL).hexdigest(),
                    },
                    stats={
                        "steps": 8,
                        "seconds_per_step": 1.0,
                        "total_generation_time": 8.0,
                    },
                )
            else:
                job.update(status="in_progress", progress=40, stage="sampling")
        return web.json_response(job)

    async def content(self, request: web.Request) -> web.Response:
        variant = request.query.get("variant", "video")
        return web.Response(body=CLIP if variant == "video" else THUMBNAIL)

    async def cancel(self, request: web.Request) -> web.Response:
        job = self.jobs[request.match_info["job_id"]]
        job["status"] = "cancelled"
        return web.json_response(job)


def _pinned_skulk_version() -> str:
    """The version of the pinned Skulk build the harness runs against."""
    import skulk

    pyproject = Path(skulk.__file__).parents[2] / "pyproject.toml"
    return str(tomllib.loads(pyproject.read_text())["project"]["version"])


async def _publish_and_install(
    root: Path,
) -> tuple[str, Manifest, SignedRuntimeRelease, Path]:
    """Build, sign and stage a complete runtime through the generic Core reader.

    The publisher command packages the child from this source tree and signs
    the release with a fresh key; the installer verifies the signature, the
    host facts and artifact bytes, then installs the exact signed wheels.
    Selection and the Core-owned service lifetime are exercised separately.
    """
    import skulk

    repo = Path(__file__).parents[1]
    work = root / "publisher"
    secure_directory(work)
    # The harness runs against a pinned Skulk source tree with no native
    # bindings built, and the build digest that binds a release to the host's
    # Skulk build hashes both packages. The harness supplies one explicit
    # stand-in for the bindings on the publisher's and the installer's path,
    # so the digest is computed and compared for real on both sides; on an
    # operator's host the installed Skulk provides the genuine package.
    harness = work / "harness-host"
    stand_in = harness / "skulk_pyo3_bindings"
    stand_in.mkdir(parents=True)
    (stand_in / "__init__.py").write_text(
        '"""Harness stand-in for the native bindings; not a Skulk build."""\n'
    )
    version = _pinned_skulk_version()
    metadata = harness / f"skulk-{version}.dist-info"
    metadata.mkdir()
    (metadata / "METADATA").write_text(
        f"Metadata-Version: 2.1\nName: skulk\nVersion: {version}\n"
    )
    sys.path.insert(0, str(harness))
    environment = dict(os.environ)
    environment["PYTHONPATH"] = os.pathsep.join(
        [str(harness), environment.get("PYTHONPATH", "")]
    )
    key = Ed25519PrivateKey.generate()
    atomic_private(work / "key", key.private_bytes_raw())
    atomic_private(
        work / "manifest.json",
        build_manifest(executable="bundle.pyz", executable_sha256="0" * 64)
        .model_dump_json()
        .encode(),
    )
    now = int(time.time())
    output = work / "release"
    try:
        built = await asyncio.to_thread(
            subprocess.run,
            [
                sys.executable,
                "-m",
                "skulk_capability_tools.build_release",
                "--spec",
                str(repo / "capability.toml"),
                "--manifest",
                str(work / "manifest.json"),
                "--private-key",
                str(work / "key"),
                "--publisher",
                "foxlight",
                "--sequence",
                "1",
                "--expires-at",
                str(now + 3600),
                "--state-schema",
                "video-studio-v1",
                "--permission",
                "Render video on the fleet through the host API",
                "--permission",
                "Keep clips, prompts, and reference assets on this host",
                "--wheelhouse",
                str((repo / ".runtime/wheelhouse").resolve(strict=True)),
                "--skulk-source",
                str(Path(skulk.__file__).parents[1]),
                "--output",
                str(output),
            ],
            cwd=repo,
            env=environment,
            capture_output=True,
            text=True,
            check=False,
            timeout=120,
        )
    finally:
        (work / "key").unlink(missing_ok=True)
    assert built.returncode == 0, built.stderr[-2000:]
    signed = SignedRuntimeRelease.model_validate_json(
        read_private(output / "release.json", RELEASE_METADATA_MAX_BYTES)
    )
    trust = PublisherTrust(
        revision=1,
        expires_at=now + 3600,
        publishers={"foxlight": key.public_key().public_bytes_raw().hex()},
    )
    atomic_private(root / "publisher-trust.json", trust.model_dump_json().encode())
    installer = RuntimeInstaller(root)
    staged = await installer.stage((output / "release.json").read_bytes(), output)
    assert staged.state == "staged"
    generation = root / "generations" / signed.runtime.digest
    # The logical child directory is stable across runtime generations; it is
    # the same signed bundle identity the owner uses for settings and history.
    node_id = "bundle-" + hashlib.sha256(BUNDLE_ID.encode()).hexdigest()[:24]
    manifest = signed.runtime.release.manifest.model_copy(
        update={"executable": str(generation / "artifacts/bundle.pyz")}
    )
    probe = await asyncio.create_subprocess_exec(
        str(runtime_interpreter(generation / "runtime")),
        "-I",
        "-B",
        "-c",
        "import importlib.util; import skulk_capability_nodes; "
        "assert importlib.util.find_spec('skulk') is None",
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(probe.communicate(), timeout=10)
    finally:
        if probe.returncode is None:
            probe.kill()
            await probe.wait()
    assert probe.returncode == 0 and not stdout and not stderr, (stdout, stderr)
    return node_id, manifest, signed, harness


@pytest.fixture
async def skulk_api() -> AsyncIterator[tuple[FakeSkulkApi, str]]:
    """Own the synthetic HTTP backend even if artifact admission fails early."""
    fake = FakeSkulkApi()
    runner = web.AppRunner(fake.app)
    await runner.setup()
    try:
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        port = int(cast("tuple[str, int]", runner.addresses[0])[1])
        yield fake, f"http://127.0.0.1:{port}"
    finally:
        await runner.cleanup()


async def test_video_studio_renders_as_a_durable_operation_under_the_owner(
    tmp_path: Path, skulk_api: tuple[FakeSkulkApi, str]
) -> None:
    """Exercise actual selected-runtime startup and effects with synthetic media."""
    fake, api_url = skulk_api

    secure_directory(tmp_path)
    node_id, manifest, signed, _ = await _publish_and_install(tmp_path)
    artifact = Path(manifest.executable)
    # The signed release is what runs: the activation points into the
    # installed release, the bytes hash to the signed digest, and the
    # packaged child carries the page and the guides.
    assert artifact.is_relative_to(tmp_path / "generations")
    assert executable_digest(artifact) == manifest.executable_sha256
    assert signed.runtime.release.manifest.title == TITLE
    assert {d.id for d in signed.runtime.release.manifest.descriptors} == {
        PLAN_ID,
        RENDER_ID,
        READINESS_ID,
        REFINE_ID,
        ASSETS_ID,
        TAKES_ID,
    }
    with zipfile.ZipFile(artifact) as packaged:
        names = set(packaged.namelist())
    assert {
        "foxlight_video_studio/child.py",
        "foxlight_video_studio/webapp.py",
        "foxlight_video_studio/guides.py",
        "foxlight_video_studio/server.py",
    } <= names
    # The bundle carries this capability and nothing else. The authoring SDK
    # (skulk_capability_sdk) is a pinned wheel in the runtime, never packed,
    # and the private host SDK is a different wheel that declares the owner
    # and management launchers. Any private module in the archive means the
    # child imported host machinery, which the public surface does not offer.
    carried = sorted(name for name in names if name.startswith("skulk_capability_"))
    assert carried == [], carried
    assert not names & {"__owner__.py", "__manage__.py"}
    child_root = tmp_path / node_id
    secure_directory(child_root)
    schema = StudioSettings.model_json_schema()
    atomic_private(
        child_root / "settings.json",
        Settings(
            revision=1,
            enabled=True,
            schema_digest=schema_digest(schema),
            # The harness opens the page from the test process, so the page
            # is kept on loopback here; the fabric reach is covered by unit
            # tests against a fake /state that lists the host's interfaces.
            values={"skulk_api_url": api_url, "page_reach": "loopback"},
        )
        .model_dump_json()
        .encode(),
    )
    atomic_private(
        tmp_path / "owner.json",
        OwnerSettings(transport_node_id="capability-host").model_dump_json().encode(),
    )
    adapter = ManagedOwner(
        ManagedConnection(plugin_id="managed.studio", state_root=str(tmp_path))
    )
    registry = LoadedExtensions([adapter])
    tags: set[str] = set()
    changed = asyncio.Event()

    async def describe(node_id: NodeId) -> tuple[CapabilityDescriptor, ...]:
        return registry.capability_descriptors

    def advertise(capability: str) -> None:
        tags.add(capability)
        changed.set()

    def withdraw(capability: str) -> None:
        tags.discard(capability)
        changed.set()

    host_context = replace(
        context(tags),
        advertise_capability=advertise,
        withdraw_capability=withdraw,
        describe_node=describe,
    )
    registry.run_startup_hooks(host_context)
    selector = RuntimeSelector(tmp_path)
    activated = await selector.activate(
        signed.runtime.digest, expected_revision=0, accept_permissions=True
    )
    assert activated.state == "complete"
    stopped = asyncio.Event()
    service = RuntimeService(tmp_path)
    serving = asyncio.create_task(service.serve(stopped))
    try:
        async with asyncio.timeout(20):
            while {d.id for d in registry.capability_descriptors} != {
                PLAN_ID,
                RENDER_ID,
                READINESS_ID,
                REFINE_ID,
                ASSETS_ID,
                TAKES_ID,
            }:
                await changed.wait()
                changed.clear()

        async def call(
            capability_id: str, payload: dict[str, object]
        ) -> dict[str, Any]:
            descriptor = next(
                d for d in registry.capability_descriptors if d.id == capability_id
            )
            entry = registry.call_handler(f"{capability_id}@{descriptor.version}")
            assert entry is not None
            result = await entry[1].handle_call(
                host_context,
                CapabilityCall(
                    call_id="studio-call",
                    capability_id=capability_id,
                    version=descriptor.version,
                    descriptor_revision=descriptor_revision(descriptor),
                    caller_node="caller",
                    target_node="capability-host",
                    timeout_seconds=15.0,
                    payload=payload,
                ),
            )
            return cast("dict[str, Any]", result)

        readiness = await call(READINESS_ID, {})
        assert readiness["ready"] is True and readiness["default_model"] == H3
        plan = await call(PLAN_ID, {"prompt": "a fox in snow", "seed": 5})
        assert (
            plan["display_name"] == "MiniMax H3"
            and plan["render_host"] == "render-host"
        )
        assert plan["lane"] == "comfy-cuda" and plan["adapter"] == "turbo_fl2v_8step"
        started = await call(
            RENDER_ID, {"op": "start", "input": {"prompt": "a fox in snow", "seed": 5}}
        )
        assert started["state"] == "queued"
        operation_id = started["operation_id"]
        duplicate = await call(
            RENDER_ID, {"op": "start", "input": {"prompt": "a fox in snow", "seed": 5}}
        )
        assert duplicate["operation_id"] == operation_id
        final: dict[str, Any] | None = None
        async with asyncio.timeout(60):
            while final is None:
                status = await call(
                    RENDER_ID, {"op": "status", "operation_id": operation_id}
                )
                if status["state"] in ("succeeded", "failed", "cancelled"):
                    final = status
                else:
                    await asyncio.sleep(0.2)
        assert final["state"] == "succeeded", final
        assert fake.created == 1
        result = final["result"]
        clip = Path(result["video_path"])
        result_clip = str(clip)
        assert clip.is_relative_to(child_root) and clip.read_bytes() == CLIP
        assert result["sha256"] == hashlib.sha256(CLIP).hexdigest()
        listing = await call(RENDER_ID, {"op": "list"})
        assert (
            listing["active"] == 0
            and listing["operations"][0]["operation_id"] == operation_id
        )
        log = await call(RENDER_ID, {"op": "log", "operation_id": operation_id})
        assert json.dumps(log)  # bounded, serializable
        # The asset library and the refinement, through the packaged child:
        # the guides ship inside the artifact and reach the chat model.
        source = tmp_path / "first.png"
        source.write_bytes(PNG)
        imported = await call(ASSETS_ID, {"op": "import", "path": str(source)})
        digest = hashlib.sha256(PNG).hexdigest()
        assert imported["imported"] == digest and imported["count"] == 1
        refine_input = {
            "prompt": "a fox in snow",
            "seconds": 6,
            "references": [{"role": "first_frame", "asset_sha256": digest}],
        }
        refine_started = await call(REFINE_ID, {"op": "start", "input": refine_input})
        refined: dict[str, Any] | None = None
        async with asyncio.timeout(60):
            while refined is None:
                status = await call(
                    REFINE_ID,
                    {"op": "status", "operation_id": refine_started["operation_id"]},
                )
                if status["state"] in ("succeeded", "failed", "cancelled"):
                    refined = status
                else:
                    await asyncio.sleep(0.2)
        assert refined["state"] == "succeeded", refined
        assert refined["result"]["prompt"] == REFINED
        assert refined["result"]["model"] == CHAT
        assert refined["result"]["guide_sha256"] == BASE_GUIDE_SHA256
        assert refined["result"]["labels"][0]["label"] == "Picture 1"
        sent = fake.chat_requests[-1]
        assert "# Video Prompt Writing Guide" in sent["messages"][0]["content"]
        assert "<Picture 1>" in sent["messages"][1]["content"]
        # The Studio page: the child reports its link through health, the
        # owner projects it, and the page answers from the packaged artifact
        # with the model name the license asks for.
        described = await request(tmp_path, DescribeExtendedRequest())
        result = cast("dict[str, Any]", described["result"])
        surfaces = {s["surface_id"]: s for s in result["nodes"][0]["surfaces"]}
        assert surfaces["studio"]["ready"] is True
        assert surfaces["comfy"]["ready"] is False and surfaces["comfy"]["url"] is None
        page_url = surfaces["studio"]["url"]
        assert page_url.startswith("http://127.0.0.1:") and "/s/" in page_url
        async with httpx.AsyncClient() as browser:
            page = await browser.get(page_url)
            assert page.status_code == 200 and "MiniMax H3" in page.text
            readiness_reply = await browser.post(page_url + "api/readiness", json={})
            assert readiness_reply.json()["ready"] is True
            clip_name = Path(result_clip).name
            partial = await browser.get(
                page_url + "media/renders/" + clip_name, headers={"Range": "bytes=0-7"}
            )
            assert partial.status_code == 206 and partial.content == CLIP[:8]
            wrong = await browser.get(page_url.replace("/s/", "/s/x"))
            assert wrong.status_code == 404
        stopped.set()
        async with asyncio.timeout(15):
            assert await serving
        disabled = selector.disable(expected_revision=1)
        assert disabled.state == "complete"
        async with asyncio.timeout(5):
            while registry.capability_descriptors or tags:
                await changed.wait()
                changed.clear()
    finally:
        stopped.set()
        await serving
        await registry.run_shutdown_hooks()
