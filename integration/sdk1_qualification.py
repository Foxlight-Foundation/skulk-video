"""Installed SDK1 transitions on full Core, with synthetic HTTP/media only.

This host-side acceptance driver requires real compiled Core bindings and exact
old/new signed runtime directories. It is not a child dependency or an author
bootstrap. No fleet, model, provider account or production state is used.
"""

import argparse
import asyncio
import hashlib
import importlib
import json
import os
import re
import sys
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from importlib.machinery import EXTENSION_SUFFIXES
from pathlib import Path
from typing import Literal, cast

import httpx
from aiohttp import web
from pydantic import JsonValue, TypeAdapter
from skulk.extensions import CapabilityCall, LoadedExtensions, descriptor_revision
from skulk.extensions.managed import ManagedConnection, ManagedOwner
from skulk.extensions.runtime_artifacts import measure_host
from skulk.extensions.runtime_install import RuntimeInstaller
from skulk.extensions.runtime_integrity import owned_generation, runtime_interpreter
from skulk.extensions.runtime_selection import RuntimeSelector
from skulk.extensions.runtime_service import RuntimeService
from skulk_capability_nodes.configuration import Settings, schema_digest
from skulk_capability_nodes.management import DescribeExtendedRequest, request
from skulk_capability_nodes.owner import OwnerSettings
from skulk_capability_sdk.storage import atomic_private, secure_directory
from skulk_capability_tools.runtime_release import SignedRuntimeRelease

from foxlight_video_studio.contracts import StudioSettings
from integration.host_fixture import context
from integration.test_owner import CLIP, PNG, FakeSkulkApi

type Record = dict[str, JsonValue]
_RECORD: TypeAdapter[Record] = TypeAdapter(Record)
_RECORDS = TypeAdapter(list[Record])
_TEXT = TypeAdapter(str)
_TEXTS = TypeAdapter(list[str])
_UNCERTAIN = "uncertain-old-sdk"
_PAYLOAD: Record = {"prompt": "possibly submitted fox", "seed": 99}


def record(value: object) -> Record:
    """Validate an external RPC value before inspecting its JSON members."""
    return _RECORD.validate_python(value, strict=True)


def text(value: object) -> str:
    """Require a string for an external operation identity or filesystem path."""
    return _TEXT.validate_python(value, strict=True)


@dataclass(frozen=True)
class Inputs:
    """Explicit immutable artifacts and a fresh, disposable host state root."""

    previous: Path | None
    candidate: Path
    trust: Path
    work: Path
    output: Path
    uncertain: bool


def _private_release_source(root: Path, label: str, source: Path) -> Path:
    """Ensure Windows artifact checkouts carry owner-only DACLs before staging."""
    if sys.platform != "win32":
        return source
    private_source = root / f"private-{label}"
    secure_directory(private_source)
    for item in sorted(source.iterdir()):
        if item.is_file():
            atomic_private(private_source / item.name, item.read_bytes())
    return private_source


class Session:
    """Use the normal Core managed adapter and service for one selected owner."""

    def __init__(self, root: Path) -> None:
        """Prepare an isolated registry without starting an owner or network node."""
        self.root = root
        self.registry = LoadedExtensions(
            [
                ManagedOwner(
                    ManagedConnection(plugin_id="managed.studio", state_root=str(root))
                )
            ]
        )
        self.tags: set[str] = set()
        self.host = context(self.tags)

    async def call(self, identifier: str, payload: dict[str, object]) -> Record:
        """Invoke the installed descriptor through its actual Core handler."""
        descriptor = next(
            d for d in self.registry.capability_descriptors if d.id == identifier
        )
        entry = self.registry.call_handler(identifier + "@" + descriptor.version)
        assert entry is not None
        return record(
            await entry[1].handle_call(
                self.host,
                CapabilityCall(
                    call_id="installed-check",
                    capability_id=identifier,
                    version=descriptor.version,
                    descriptor_revision=descriptor_revision(descriptor),
                    caller_node="caller",
                    target_node="capability-host",
                    timeout_seconds=15.0,
                    payload=payload,
                ),
            )
        )

    async def page(self) -> str:
        """Read the live ticketed Studio surface from the owner management API."""
        described = await request(self.root, DescribeExtendedRequest())
        nodes = _RECORDS.validate_python(
            record(described["result"])["nodes"], strict=True
        )
        surfaces = _RECORDS.validate_python(nodes[0]["surfaces"], strict=True)
        return next(text(s["url"]) for s in surfaces if s["surface_id"] == "studio")


@asynccontextmanager
async def session(root: Path) -> AsyncGenerator[Session]:
    """Start and drain an actual selected owner through Core's service lifetime."""
    active = Session(root)
    active.registry.run_startup_hooks(active.host)
    stopped = asyncio.Event()
    serving = asyncio.create_task(RuntimeService(root).serve(stopped))
    try:
        try:
            async with asyncio.timeout(45):
                while len(active.registry.capability_descriptors) != 6:
                    assert not serving.done(), "owner stopped before discovery"
                    await asyncio.sleep(0.1)
        except TimeoutError:
            status_path = root / "service-status.json"
            svc = status_path.read_text() if status_path.is_file() else "missing"
            try:
                desc = json.dumps(await request(root, DescribeExtendedRequest()))
            except Exception as err:
                desc = repr(err)
            raise AssertionError(
                f"discovery timed out: service={svc} describe={desc}"
            ) from None
        yield active
    finally:
        stopped.set()
        try:
            assert await asyncio.wait_for(serving, 45)
        finally:
            await active.registry.run_shutdown_hooks()


async def seed_uncertainty(root: Path, previous: Path, digest: str, node: str) -> None:
    """Have the installed old SDK write an in-flight submission while stopped.

    This models a process lost during submission. It never writes SQL directly
    or asks the candidate SDK to impersonate the previous journal writer.
    """
    expression = """import json,sys
from pathlib import Path
from skulk_capability_sdk.contracts import Manifest
from skulk_capability_sdk.operations import OperationJournal,input_digest
from skulk_capability_sdk.storage import identity,secure_directory
root,old,node=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
raw=json.loads((old/'release.json').read_text())['runtime']['release']['manifest']
manifest=Manifest.model_validate_json(json.dumps(raw))
scope=identity(root/node/'identity')+'/video.render@1.0.0'
payload={'prompt':'possibly submitted fox','seed':99}
secure_directory(root/node/'video-studio')
journal=OperationJournal(root/node/'video-studio/operations.sqlite3',manifest.operations)
journal.reserve('uncertain-old-sdk',input_digest(scope,payload),payload,scope)
journal.update('uncertain-old-sdk',scope=scope,state='running',submission='uncertain')
"""
    python = runtime_interpreter(owned_generation(root, digest) / "runtime")
    process = await asyncio.create_subprocess_exec(
        str(python),
        "-I",
        "-B",
        "-c",
        expression,
        str(root),
        str(previous),
        node,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        output, error = await asyncio.wait_for(process.communicate(), 20)
        assert process.returncode == 0 and not output and not error, (output, error)
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()


async def render(active: Session, seed: int) -> Record:
    """Create one synthetic render and prove duplicate start cannot submit twice."""
    payload: dict[str, object] = {
        "op": "start",
        "input": {"prompt": "an installed fox in snow", "seed": seed},
    }
    started = await active.call("video.render", payload)
    identifier = text(started["operation_id"])
    assert (await active.call("video.render", payload))["operation_id"] == identifier
    async with asyncio.timeout(60):
        while True:
            status = await active.call(
                "video.render", {"op": "status", "operation_id": identifier}
            )
            if status["state"] in ("succeeded", "failed", "cancelled"):
                assert status["state"] == "succeeded", status
                return status
            await asyncio.sleep(0.2)


async def check_page(active: Session, clips: dict[str, str]) -> None:
    """Fetch the actual packed page, attributed JavaScript and bounded media ranges."""
    page = await active.page()
    async with httpx.AsyncClient() as browser:
        response = await browser.get(page)
        assert response.status_code == 200 and 'id="root"' in response.text
        scripts = re.findall(r'<script[^>]+src="([^"]+)"', response.text)
        assert scripts
        script = await browser.get(page + scripts[0].removeprefix("./"))
        assert script.status_code == 200 and "MiniMax H3" in script.text
        for clip in clips:
            response = await browser.get(
                page + "media/renders/" + Path(clip).name,
                headers={"Range": "bytes=0-7"},
            )
            assert response.status_code == 206 and response.content == CLIP[:8]
        if clips:
            response = await browser.get(
                page + "media/assets/" + hashlib.sha256(PNG).hexdigest()
            )
            assert response.status_code == 200 and response.content == PNG


async def qualify(inputs: Inputs) -> None:
    """Qualify retained state and replay fences through five installed generations."""
    # Importing an empty stand-in is insufficient for installed qualification.
    assert importlib.import_module("skulk_pyo3_bindings").__file__
    assert any(
        module.__name__.startswith("skulk_pyo3_bindings.")
        and any(
            (module.__file__ or "").endswith(suffix) for suffix in EXTENSION_SUFFIXES
        )
        for module in tuple(sys.modules.values())
    ), "full Core's compiled bindings are required"
    host = measure_host()
    root = inputs.work.absolute()
    if root.exists():
        raise ValueError("qualification requires a fresh state root")
    secure_directory(root)
    root = root.resolve()
    os.environ["SKULK_HOME"] = str(root / "isolated-core-home")
    atomic_private(root / "publisher-trust.json", inputs.trust.read_bytes())
    versions: dict[str, str] = {}
    releases: dict[str, SignedRuntimeRelease] = {}
    sources: dict[str, Path] = {}
    stages: list[tuple[str, Path]] = [("candidate", inputs.candidate)]
    if inputs.previous is not None:
        stages.insert(0, ("issued", inputs.previous))
    for label, raw_source in stages:
        source = _private_release_source(root, label, raw_source)
        sources[label] = source
        raw = (source / "release.json").read_bytes()
        releases[label] = SignedRuntimeRelease.model_validate_json(raw)
        assert releases[label].runtime.protocol == 2
        assert releases[label].runtime.release.manifest.protocol == 4
        assert releases[label].runtime.release.manifest.effect == "governed"
        assert (await RuntimeInstaller(root).stage(raw, source)).state == "staged"
        versions[label] = releases[label].runtime.digest
    highest = releases["candidate"].runtime.release.sequence
    if "issued" in releases:
        assert highest > releases["issued"].runtime.release.sequence
    node = "bundle-" + hashlib.sha256(b"foxlight.video-studio").hexdigest()[:24]
    child = root / node
    secure_directory(child)
    fake = FakeSkulkApi()
    backend = web.AppRunner(fake.app)
    await backend.setup()
    checks: list[Record] = []
    renders: list[str] = []
    clips: dict[str, str] = {}
    selector = RuntimeSelector(root)
    revision = 0
    try:
        site = web.TCPSite(backend, "127.0.0.1", 0)
        await site.start()
        port = cast(tuple[str, int], backend.addresses[0])[1]
        settings = (
            Settings(
                revision=1,
                enabled=True,
                schema_digest=schema_digest(StudioSettings.model_json_schema()),
                values={
                    "skulk_api_url": f"http://127.0.0.1:{port}",
                    "page_reach": "loopback",
                },
            )
            .model_dump_json()
            .encode()
        )
        atomic_private(child / "settings.json", settings)
        atomic_private(
            root / "owner.json",
            OwnerSettings(transport_node_id="capability-host")
            .model_dump_json()
            .encode(),
        )
        asset = root / "first.png"
        asset.write_bytes(PNG)
        if inputs.uncertain:
            seed_label = "issued" if "issued" in versions else "candidate"
            await seed_uncertainty(
                root, sources[seed_label], versions[seed_label], node
            )
        phases: tuple[tuple[str, Literal["issued", "candidate"] | None], ...] = (
            (
                ("issued", "issued"),
                ("updated", "candidate"),
                ("restarted", None),
                ("rolled-back", "issued"),
                ("restored", "candidate"),
            )
            if inputs.previous is not None
            else (
                ("installed", "candidate"),
                ("restarted", None),
            )
        )
        for label, version in phases:
            if label == "rolled-back":
                try:
                    await selector.activate(
                        versions["issued"], expected_revision=revision
                    )
                except ValueError as error:
                    assert str(error) == "rollback requires explicit selection", error
                else:
                    raise AssertionError("rollback silently authorized")
            if version is not None:
                selected = await selector.activate(
                    versions[version],
                    expected_revision=revision,
                    accept_permissions=True,
                    rollback=label == "rolled-back",
                )
                assert selected.state == "complete"
                revision += 1
            async with session(root) as active:
                assert (await active.call("video.readiness", {}))["ready"] is True
                if inputs.uncertain:
                    status = await active.call(
                        "video.render", {"op": "status", "operation_id": _UNCERTAIN}
                    )
                    assert (
                        status["state"] == "interrupted"
                        and status["submission"] == "uncertain"
                    ), status
                    repeated = await active.call(
                        "video.render",
                        {"op": "start", "operation_id": _UNCERTAIN, "input": _PAYLOAD},
                    )
                    assert (
                        repeated["state"] == "interrupted"
                        and repeated["submission"] == "uncertain"
                    ), repeated
                for identifier in renders:
                    status = await active.call(
                        "video.render", {"op": "status", "operation_id": identifier}
                    )
                    assert status["state"] == "succeeded", status
                    assert (
                        Path(text(record(status["result"])["video_path"])).read_bytes()
                        == CLIP
                    )
                if label in ("issued", "updated", "installed") and not inputs.uncertain:
                    status = await render(active, 5 + len(renders))
                    identifier = text(status["operation_id"])
                    renders.append(identifier)
                    marks = await active.call(
                        "video.takes", {"op": "keep", "operation_id": identifier}
                    )
                    assert identifier in _TEXTS.validate_python(
                        marks["kept"], strict=True
                    )
                    imported = await active.call(
                        "video.assets", {"op": "import", "path": str(asset)}
                    )
                    assert imported["imported"] == hashlib.sha256(PNG).hexdigest()
                    clip = Path(text(record(status["result"])["video_path"]))
                    clips[str(clip)] = hashlib.sha256(clip.read_bytes()).hexdigest()
                marks = await active.call("video.takes", {"op": "list"})
                assert set(renders) <= set(
                    _TEXTS.validate_python(marks["kept"], strict=True)
                )
                if renders:
                    library = await active.call("video.assets", {"op": "list"})
                    assert library["count"] == 1
                    assets = _RECORDS.validate_python(library["assets"], strict=True)
                    assert assets[0]["sha256"] == hashlib.sha256(PNG).hexdigest()
                listing = await active.call("video.render", {"op": "list"})
                listed = _RECORDS.validate_python(listing["operations"], strict=True)
                assert {text(item["operation_id"]) for item in listed} == (
                    {_UNCERTAIN} if inputs.uncertain else set(renders)
                )
                await check_page(active, clips)
                assert (child / "settings.json").read_bytes() == settings
                assert fake.created == len(renders)
                assert all(
                    hashlib.sha256(Path(p).read_bytes()).hexdigest() == d
                    for p, d in clips.items()
                )
                checks.append(
                    {
                        "phase": label,
                        "passed": True,
                        "render_submissions": fake.created,
                        "settings_retained": True,
                        "scenario": "uncertain" if inputs.uncertain else "history",
                        "state_retained": True,
                        "no_duplicate_submissions": True,
                    }
                )
                print(json.dumps(checks[-1]), flush=True)
        current = selector.current()
        assert current is not None and current.highest_sequence == highest
        assert selector.disable(expected_revision=revision).state == "complete"
    finally:
        await backend.cleanup()
    inputs.output.parent.mkdir(parents=True, exist_ok=True)
    inputs.output.write_text(
        json.dumps(
            {
                "passed": True,
                "host_platform": host.platform,
                "host_python": host.python_version,
                "host_skulk": host.skulk_version,
                "host_build_sha256": host.skulk_build_sha256,
                "compiled_host_bindings": True,
                "normal_core_install_selection_service": True,
                "explicit_rollback_required": inputs.previous is not None,
                "highest_sequence_retained": True,
                "uncertain": inputs.uncertain,
                "phases": checks,
            },
            indent=2,
        )
        + "\n"
    )


def main() -> None:
    """Require exact artifact directories and an unused disposable state root."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--previous", type=Path, default=None)
    for name in ("candidate", "trust", "work", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--uncertain", action="store_true")
    args = parser.parse_args()
    asyncio.run(
        qualify(
            Inputs(
                previous=cast(Path | None, args.previous),
                candidate=cast(Path, args.candidate),
                trust=cast(Path, args.trust),
                work=cast(Path, args.work),
                output=cast(Path, args.output),
                uncertain=cast(bool, args.uncertain),
            )
        )
    )


if __name__ == "__main__":
    main()
