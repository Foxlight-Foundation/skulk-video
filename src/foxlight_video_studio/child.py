"""The Video Studio child process: IPC loop, dispatch, and durable renders.

Reading guide for capability authors
-----------------------------------
Start with ``main`` (owner-supplied startup), then ``run`` (SDK handshake and
message loop), then ``Studio.__init__`` (application services). The two front
doors, ``invoke`` and ``local``, share those services but have different
admission paths: the owner admits fabric calls; the ticket-scoped page is an
operator surface and supplies effect authority locally.

SDK responsibilities here are typed envelopes, wire framing, protected
startup/storage, and durable-operation reservation/dispatch/observation.
Studio responsibilities are choosing paths/scopes and adapters, interpreting
H3 card facts, maintaining assets, and serving the application. No production
module imports Skulk or the private host package; ``SkulkApi`` is HTTP.

The journal, runner and service have different jobs: the journal remembers
ownership; the runner advances work through an adapter; the service handles
the operation verbs. Renders and rewrites use separate instances because
their queues, timeouts and recovery semantics differ. Keep expensive work in
those runners, not inside an owner invocation's short call budget.

This is a protocol 4 child with unary descriptors, not a streaming example.
Health confirms the child answers; ``readiness`` observes whether its model
dependencies can work. Owner supervision is not an OS sandbox, and the local
page is not an example of multi-user authentication.
"""

import argparse
import asyncio
import json
import secrets
import sys
import threading
import time
from contextlib import suppress
from pathlib import Path
from typing import Final, final

from pydantic import JsonValue, ValidationError
from skulk_capability_sdk.contracts import (
    Contract,
    Health,
    Hello,
    Invoke,
    Manifest,
    Result,
    Shutdown,
    Startup,
    SurfaceReport,
    canonical,
    manifest_digest,
)
from skulk_capability_sdk.ipc import open_local_connection
from skulk_capability_sdk.operations import (
    OperationCall,
    OperationJournal,
    OperationLogs,
    OperationPlan,
    OperationRunner,
    OperationService,
)
from skulk_capability_sdk.serving import advertised_host, peer_allowed
from skulk_capability_sdk.storage import read_startup, secure_directory
from skulk_capability_sdk.wire import read_message, write_message

from .assets import AssetLibrary, AssetRefused
from .contracts import (
    ASSETS_ID,
    COMFY_SURFACE,
    PLAN_ID,
    READINESS_ID,
    REFINE_ID,
    RENDER_ID,
    STUDIO_SURFACE,
    TAKES_ID,
    AssetsCall,
    AssetsReport,
    LaneReport,
    ReadinessReport,
    ReadinessRequest,
    RefineResult,
    RenderPlan,
    RenderRequest,
    RenderResult,
    StudioSettings,
    TakesCall,
    TakesReport,
)
from .history import adopt_history
from .media import asset_dimensions
from .planning import (
    PlanError,
    card_engine,
    card_speed,
    complete_from_keyframe,
    default_h3_model,
    first_mode,
    is_h3,
    is_ltx,
    plan_render,
    quality_options,
    video_lane,
)
from .reach import ALL_INTERFACES, FABRIC, LOOPBACK, LOOPBACK_ADDRESS, choose_advertised
from .refine import ChatRefineAdapter, RefineRefused, plan_digest
from .render import RenderRefused, SkulkRenderAdapter
from .server import StudioServer
from .skulk_api import ApiError, SkulkApi, UnusableReply
from .sources import gather_media, motion_frame_count
from .speed import TimingLog
from .takes import TakeMarks
from .thumbnails import ThumbnailBackfill
from .webapp import WebApp

DATA_DIRECTORY = "video-studio"
"""Per-node durable state under the child's working directory: the operation
journal, logs, fetched clips, and the asset library."""
PLAN_VALID_SECONDS = 600
REFINE_POLL_SECONDS = 2.0
REFINE_ADAPTER_SECONDS = 60.0
"""Bound on one refine adapter call: submit reads the catalog and fleet, an
observation only inspects an owned task; the completion itself runs inside
the task under the settings' refine bound."""
FIRST_PASS_SECONDS = 10.0
"""Bound on the still sweep a take listing waits for. Stills are small and the
host API is on the same fleet, so a whole journal's worth lands well inside
this; whatever does not is finished in the background. It has to stay well
under the manifest's call budget, because a listing arriving on the descriptor
path spends the wait inside that budget before it answers."""
REACH_RETRY_SECONDS: Final = 5.0
"""How often the child asks Skulk for the host's address until it has one."""
REACH_REFRESH_SECONDS: Final = 60.0
"""How often it asks again afterwards: an interface that comes up after Skulk
(the tailnet, typically) should replace a lesser address in the link."""
ADAPTER_CALL_SECONDS = 900.0
"""Bound on one adapter call: a submit carries reference files and a
completed observation downloads the clip, both over the host API."""
MAX_RESULT_BYTES = 65000
"""A reply, measured as the wire encodes it, must fit the 64 KiB frame; a
larger one fails its call instead of the channel."""


def scope_for(node_id: str, manifest: Manifest, descriptor_id: str) -> str:
    """The journal scope of one descriptor: installed node plus qualified identity.

    Not the descriptor's revision: that is a digest of its schemas, which a
    release changes whenever the contract grows a field, and a scope that
    moved with it hid every earlier take (``history.adopt_history``).
    """
    descriptor = next(d for d in manifest.descriptors if d.id == descriptor_id)
    return f"{node_id}/{descriptor.qualified_id}"


@final
class Studio:
    """Everything the child owns for one installed node."""

    def __init__(
        self, startup: Startup, root: Path, api: SkulkApi | None = None
    ) -> None:
        """Assemble SDK operation machinery around application adapters.

        ``root`` is capability-owned state under the owner's working directory,
        not a shared Skulk engine directory. ``api`` is injectable so tests can
        supply bounded fake responses without a live fleet. Each service and
        runner must use the same scope; the SDK checks that relationship.

        Configuration may tighten the runtime bound but cannot raise the
        manifest's signed ceiling. Queue size, journal retention and clip
        retention are separate policies: keeping media does not keep a journal
        display record forever. Constructing these services does not start
        workers or submit any job; ``start`` owns their running lifetime.
        """
        self.startup = startup
        self.manifest = startup.manifest
        self.settings = (
            StudioSettings.model_validate(startup.configuration)
            if startup.configuration is not None
            else StudioSettings()
        )
        self.root = root
        secure_directory(root)
        self.api = api or SkulkApi(self.settings.skulk_api_url)
        declared = self.manifest.operations
        assert declared is not None
        # The operator's render timeout is the wall-clock bound the runner
        # cancels at; the manifest's bound is the ceiling it can never exceed.
        bounds = declared.model_copy(
            update={
                "max_runtime_seconds": min(
                    self.settings.render_timeout_seconds, declared.max_runtime_seconds
                )
            }
        )
        self.scope = scope_for(startup.node_id, self.manifest, RENDER_ID)
        self.refine_scope = scope_for(startup.node_id, self.manifest, REFINE_ID)
        # Before either journal opens: bring records filed under an earlier
        # contract revision into the stable scope, so no take drops out of
        # the page when a release changes the contract.
        adopt_history(root / "operations.sqlite3", root / "logs", self.scope)
        adopt_history(root / "refinements.sqlite3", root / "logs", self.refine_scope)
        self.journal = OperationJournal(root / "operations.sqlite3", bounds)
        # The log directory is validated like the media directories: a link
        # here would let predictable log names read or write elsewhere.
        secure_directory(root / "logs")
        self.logs = OperationLogs(root / "logs", bounds)
        # The built web app, when one is packed; the server serves it first.
        self.webapp = WebApp()
        self.marks = TakeMarks(root / "takes.json")
        # Every finished render teaches its host's speed on its card; the
        # estimates are learned here rather than carried from other machines.
        self.timings = TimingLog(root / "timings.json")
        self.adapter = SkulkRenderAdapter(
            self.api,
            assets=root / "assets",
            renders=root / "renders",
            default_model=self.settings.default_model,
            keep_renders=self.settings.keep_renders,
            kept=lambda: self.marks.kept_jobs,
            pruned=self.marks.mark_pruned,
            timings=self.timings,
        )
        self.runner = OperationRunner(
            self.journal,
            self.logs,
            self.adapter,
            scope=self.scope,
            poll_seconds=5.0,
            adapter_seconds=float(
                min(ADAPTER_CALL_SECONDS, self.settings.render_timeout_seconds)
            ),
            result_schema=RenderResult.model_json_schema(),
        )
        self.service = OperationService(
            scope=self.scope,
            journal=self.journal,
            logs=self.logs,
            runner=self.runner,
            plan=self._plan_operation,
        )
        self.assets = AssetLibrary(root / "assets")
        # Refinements have their own journal and bound: the runner cancels at
        # the journal's runtime bound, and the refine bound is the operator's
        # own setting, not the render's.
        refine_bounds = declared.model_copy(
            update={
                "max_runtime_seconds": min(
                    self.settings.refine_timeout_seconds, declared.max_runtime_seconds
                )
            }
        )
        self.refine_journal = OperationJournal(
            root / "refinements.sqlite3", refine_bounds
        )
        self.refine_adapter = ChatRefineAdapter(
            self.api,
            self.assets,
            root / "refinements",
            refine_model=self.settings.refine_model,
            timeout_seconds=float(self.settings.refine_timeout_seconds),
        )
        self.refine_runner = OperationRunner(
            self.refine_journal,
            self.logs,
            self.refine_adapter,
            scope=self.refine_scope,
            poll_seconds=REFINE_POLL_SECONDS,
            adapter_seconds=REFINE_ADAPTER_SECONDS,
            result_schema=RefineResult.model_json_schema(),
        )
        self.refine_service = OperationService(
            scope=self.refine_scope,
            journal=self.refine_journal,
            logs=self.logs,
            runner=self.refine_runner,
            plan=self._refine_plan,
        )
        self.backfill = ThumbnailBackfill(
            self.journal, self.adapter, self.marks, scope=self.scope
        )
        self._stills: asyncio.Task[int] | None = None
        # Set once the first still pass is done; a take listing waits for it.
        self._stills_settled = asyncio.Event()
        self._reach: asyncio.Task[None] | None = None
        self.reach_retry_seconds = REACH_RETRY_SECONDS
        self.reach_refresh_seconds = REACH_REFRESH_SECONDS
        self.server = StudioServer(
            local=self.local,
            assets=self.assets,
            renders=root / "renders",
            refinements=root / "refinements",
            webapp=self.webapp,
        )

    async def start(self) -> None:
        """Start the render and refine workers, the Studio page, and the sweep
        that fills in the stills of takes recorded without one."""
        self.runner.start()
        self.refine_runner.start()
        reach = self.settings.page_reach
        loop = asyncio.get_running_loop()
        serve_host = self.startup.serve_host
        if reach == FABRIC and serve_host is not None:
            # The host chose where the page may be opened: loopback and its
            # tailnet address, for loopback and tailnet callers only.
            self.server.admit = peer_allowed
            self.server.advertise = advertised_host(self.startup)
            self.server.start(loop, bind=LOOPBACK_ADDRESS)
            self._reach = asyncio.create_task(self._serve_on(serve_host))
        else:
            if reach not in (LOOPBACK, FABRIC):
                self.server.advertise = reach
            self.server.start(
                loop, bind=LOOPBACK_ADDRESS if reach == LOOPBACK else ALL_INTERFACES
            )
            if reach == FABRIC:
                # A host that gives no serve address (an older Skulk, or no
                # Tailscale): the page serves the fabric as it always has.
                self._reach = asyncio.create_task(self._find_reach())
        self._stills = asyncio.create_task(self._fill_stills())

    async def _serve_on(self, serve_host: str) -> None:
        """Serve on the host's tailnet address once it can be bound.

        Tailscale can come up after the owner starts this child, at boot for
        one. Until the address binds, the page serves on loopback and links
        it there; the tailnet link replaces it without a restart.
        """
        while True:
            # Each try is a bind with a side effect, not a condition to wait on.
            if self.server.listen(serve_host):
                return
            await asyncio.sleep(self.reach_retry_seconds)

    async def _find_reach(self) -> None:
        """Learn the host's fabric address from Skulk and name it in the link.

        The page is already bound on every interface; until Skulk reports an
        address the surface stays not ready rather than naming a loopback
        link no other browser can open. Skulk may still be starting beside
        the child, so this keeps asking, and it keeps looking afterwards at a
        slower pace: the tailnet interface can come up after Skulk has already
        listed the LAN, and the better address then replaces the link. A
        reply Skulk cannot give leaves the link as it was.
        """
        while True:
            try:
                addresses = await self.api.host_addresses(self.startup.transport_id)
            except (ApiError, OSError):
                addresses = None
            if addresses is not None:
                chosen = choose_advertised(addresses)
                if chosen is not None and chosen != self.server.advertise:
                    self.server.advertise = chosen
            await asyncio.sleep(
                self.reach_refresh_seconds
                if self.server.advertise is not None
                else self.reach_retry_seconds
            )

    async def _fill_stills(self) -> int:
        """Fill the missing stills; returns how many were filled.

        The first pass is what a take listing waits for, so the page is open
        at once but never reads a record the sweep is about to amend. It is
        bounded, and a pass that cannot reach the host API returns straight
        away, so neither a slow API nor an absent one holds a listing up.
        """
        filled = 0
        try:
            async with asyncio.timeout(FIRST_PASS_SECONDS):
                # Clips an earlier release pruned carry no mark; they are named
                # once here, before a listing is served, so their takes read as
                # removed rather than as clips that will not load.
                await asyncio.to_thread(self.backfill.mark_missing_clips)
                filled, _ = await self.backfill.sweep()
        except TimeoutError:
            # Whatever is left is finished by the sweep below, in background.
            pass
        finally:
            self._stills_settled.set()
        return filled + await self.backfill.run()

    async def _settled(self) -> None:
        """Wait for the first still pass, so a listing cannot read past it.

        The web app hydrates a finished take once, so a row it reads before
        the record is amended keeps its placeholder until the operator
        reloads, which is the one thing the sweep exists to prevent.
        """
        with suppress(TimeoutError):
            await asyncio.wait_for(
                self._stills_settled.wait(), FIRST_PASS_SECONDS + 1.0
            )

    async def stop(self) -> None:
        """Stop the page and the workers, close the API client; rows stay."""
        reach = self._reach
        self._reach = None
        if reach is not None:
            _ = reach.cancel()
            with suppress(asyncio.CancelledError):
                await reach
        stills = self._stills
        self._stills = None
        if stills is not None:
            _ = stills.cancel()
            # The sweep amends one record at a time, so a cancelled one
            # leaves the journal consistent and the next start resumes it.
            with suppress(asyncio.CancelledError):
                _ = await stills
        await asyncio.to_thread(self.server.stop)
        await self.runner.stop()
        await self.refine_runner.stop()
        await self.api.close()

    async def local(self, kind: str, payload: dict[str, JsonValue]) -> Contract:
        """One request from the Studio page, on the loop, through the same code
        the descriptors run; the page holds effect authority the way an
        operator at the host does."""
        if kind == "readiness":
            return await self.readiness(ReadinessRequest.model_validate(payload).model)
        if kind == "plan":
            return await self.plan(payload)
        if kind == "render":
            await self._settled()
            return await self.service.dispatch(
                OperationCall.model_validate(payload), "effect"
            )
        if kind == "refine":
            return await self.refine_service.dispatch(
                OperationCall.model_validate(payload), "effect"
            )
        if kind == "assets":
            return await self.assets_call(payload)
        if kind == "takes":
            # The marks name pruned clips the first pass may still be adding.
            await self._settled()
            return await self.takes_call(payload)
        raise ValueError("unknown request")

    async def plan(self, payload: dict[str, JsonValue]) -> RenderPlan:
        """Resolve a request against the live catalog and fleet.

        A request that leaves the seed blank gets one here, so every plan
        names the seed it will render with and a finished clip can be run
        again or varied. The caller sends the plan's seed back with its
        digest; ``plan_render`` itself stays pure, so a start re-plans to
        exactly the reviewed plan.
        """
        request = RenderRequest.model_validate_json(json.dumps(payload))
        if request.seed is None:
            request = request.model_copy(update={"seed": secrets.randbelow(2**32)})
        # The keyframe's shape comes from the library on disk, off the loop;
        # the same completion runs again at submission, so the digests agree.
        completed = await asyncio.to_thread(
            complete_from_keyframe, request, self._asset_dimensions
        )
        keyframe = completed is not request
        # A source clip, an opening image or motion paths are read from the
        # library, off the loop, so the plan can refuse one that cannot fit.
        media = await asyncio.to_thread(
            gather_media,
            completed,
            self.assets.clip,
            self._asset_dimensions,
            lambda sha256: motion_frame_count(self.assets.directory, sha256),
            self.assets.kinds_of,
        )
        models, nodes, placed = await self.api.catalog_and_fleet()
        plan = plan_render(
            completed,
            models,
            nodes,
            placed,
            default_model=self.settings.default_model,
            timings=self.timings.timings(),
            media=media,
            unreadable=self.api.unreadable_cards,
        )
        return plan.model_copy(update={"canvas_from": "keyframe"}) if keyframe else plan

    def _asset_dimensions(self, sha256: str) -> tuple[int, int] | None:
        return asset_dimensions(self.assets.directory, sha256)

    async def _plan_operation(self, payload: dict[str, JsonValue]) -> OperationPlan:
        """Adapt the detailed Studio plan to the SDK's standard plan envelope.

        The direct ``video.plan`` reply is a ``RenderPlan``. The render route's
        ``op=plan`` reply is an ``OperationPlan``: bounded summary plus completed
        start input, estimate, digest and descriptive expiry. Callers should
        reuse that input so the chosen seed is not lost. ``expires_at`` is not
        an authorization check performed by the render adapter.
        """
        plan = await self.plan(payload)
        # A summary is bounded text, not a second serialized RenderPlan.
        # Keep execution identity and seed ahead of optional scene prompts
        # and descriptive fields; the complete effective input follows it.
        summary = json.dumps(
            {
                "seed": plan.seed,
                "model": plan.model,
                "mode": plan.mode,
                "size": f"{plan.width}x{plan.height}",
                "frames": plan.frames,
                "steps": plan.steps,
                "pipeline": plan.pipeline,
                "decoder": plan.decoder,
                "duration": plan.duration,
                "audio": plan.audio,
                "adapter": plan.adapter,
            },
            separators=(",", ":"),
        )
        # The same digest a start echoes back: one value binds the review. The
        # effective input carries the seed the plan chose and the digest, so a
        # caller starts exactly what it reviewed without reading the summary.
        effective: dict[str, JsonValue] = {
            **payload,
            "seed": plan.seed,
            "plan_digest": plan.plan_digest,
        }
        return OperationPlan(
            plan_digest=plan.plan_digest,
            summary=summary[:512],
            estimated_seconds=plan.estimated_seconds,
            expires_at=int(time.time()) + PLAN_VALID_SECONDS,
            input=effective,
        )

    async def _refine_plan(self, payload: dict[str, JsonValue]) -> OperationPlan:
        """Review the chat card/guide/labels without starting a completion.

        The rewrite adapter recomputes this digest at submit when the request
        carries it. Resolution can still refuse an unavailable card or an
        inadequate context budget before any chat inference is sent.
        """
        prepared = await self.refine_adapter.prepare(payload)
        summary = json.dumps(
            {
                "model": prepared.model,
                "guide": prepared.guide,
                "mode": prepared.mode,
                "labels": [label.label for label in prepared.labels],
            }
        )
        return OperationPlan(
            plan_digest=plan_digest(
                prepared.request, prepared.model, prepared.guide, prepared.labels
            ),
            summary=summary[:512],
            estimated_seconds=None,
            expires_at=int(time.time()) + PLAN_VALID_SECONDS,
        )

    async def takes_call(self, payload: dict[str, JsonValue]) -> TakesReport:
        """Keep a take's media from the clip pruner, release it, or delete it.

        The journal's record of what ran is not rewritten: what an operator
        owns is the artifact, so `delete` removes the clip and its thumbnail
        and marks the take gone, and the listing stops offering it.
        A keep mark does not pin the SDK's old display rows or back up the clip.
        """
        call = TakesCall.model_validate(payload)
        if call.operation_id is not None:
            job = self._job_of(call.operation_id)
            if call.op == "delete":
                if job is not None:
                    try:
                        await asyncio.to_thread(self.adapter.remove, job)
                    except (OSError, ApiError) as error:
                        # Reported rather than swallowed: a take called deleted
                        # while its clip is on disk is worse than a refusal.
                        raise ValueError(
                            f"the take could not be deleted: {error}"
                        ) from error
                self.marks.mark_deleted(call.operation_id)
            elif call.op in ("keep", "forget"):
                self.marks.keep(call.operation_id, job, call.op == "keep")
        kept = tuple(sorted(self.marks.kept))
        deleted = tuple(sorted(self.marks.deleted))
        return TakesReport(
            kept=kept,
            pruned=self.marks.reported_pruned(
                TakeMarks.report_bytes(kept) + TakeMarks.report_bytes(deleted)
            ),
            deleted=deleted,
        )

    def _job_of(self, operation_id: str) -> str | None:
        """The render job of one operation, from this child's own journal.

        Never from the caller: a path on disk is derived from it, so only the
        journal's own record of what ran may name it.
        """
        record = self.journal.status(operation_id, self.scope)
        result = None if record is None else record.result
        job = None if result is None else result.get("job_id")
        return job if isinstance(job, str) and job else None

    async def assets_call(self, payload: dict[str, JsonValue]) -> AssetsReport:
        """One library verb; the file work runs off the loop."""
        call = AssetsCall.model_validate(payload)
        if call.op == "import":
            assert call.path is not None
            # The copy runs in a thread the call's deadline cannot stop; the
            # flag makes it stop itself, so a call that timed out never
            # publishes an asset afterwards.
            gone = threading.Event()
            try:
                imported = await asyncio.to_thread(
                    self.assets.import_file, call.path, gone.is_set
                )
            except asyncio.CancelledError:
                gone.set()
                raise
            return await asyncio.to_thread(self.assets.report, imported=imported)
        if call.op == "take":
            assert call.operation_id is not None
            job = self._job_of(call.operation_id)
            if job is None:
                raise AssetRefused("that take has no finished clip to add")
            clip = self.adapter.clip_of(job)
            gone = threading.Event()
            try:
                imported = await asyncio.to_thread(
                    self.assets.import_file, str(clip), gone.is_set
                )
            except asyncio.CancelledError:
                gone.set()
                raise
            return await asyncio.to_thread(self.assets.report, imported=imported)
        if call.op == "label":
            assert call.asset_sha256 is not None and call.label is not None
            await asyncio.to_thread(self.assets.label, call.asset_sha256, call.label)
        elif call.op == "remove":
            assert call.asset_sha256 is not None
            await asyncio.to_thread(self.assets.remove, call.asset_sha256)
        return await asyncio.to_thread(self.assets.report)

    async def readiness(self, model: str | None = None) -> ReadinessReport:
        """Observe readiness and the selected card's controls without placement."""
        requested_model = model
        reasons: list[str] = []
        try:
            models, nodes, placed = await self.api.catalog_and_fleet()
        except UnusableReply as error:
            return ReadinessReport(
                ready=False, api_reachable=True, reasons=(str(error),)
            )
        except (ApiError, OSError):
            return ReadinessReport(
                ready=False,
                api_reachable=False,
                reasons=("the Skulk API did not answer",),
            )
        except Exception:  # noqa: BLE001 - the report must always be produced
            return ReadinessReport(
                ready=False,
                api_reachable=False,
                reasons=("the Skulk API answered unexpectedly",),
            )
        video_models = tuple(model.id for model in models)[:32]
        # Read beside this catalog, but kept on the client, so a card another
        # read could not parse is named only when this read did not list it.
        unreadable = tuple(
            card
            for card in self.api.unreadable_cards
            if all(model.id != card for model in models)
        )
        if not video_models:
            reasons.append(
                "this Studio cannot read the catalog's video cards; "
                "update it from Plugins"
                if unreadable
                else "no video card is in the catalog "
                "(Skulk lists them unless SKULK_ENABLE_VIDEO_MODELS is false)"
            )
        default = self.settings.default_model or default_h3_model(models, nodes, placed)
        # A lane lists at most four cards, so the card the page asked about and
        # the default come first: the page reads its selected card's standing
        # from this list, and a host holding more cards must not hide it.
        lanes: list[LaneReport] = []
        for node in nodes:
            if video_lane(node) is None:
                continue
            comfy = tuple(
                tag
                for tag in node.backends
                if tag.startswith("comfy") or tag.startswith("mlx_video")
            )
            held = tuple(
                sorted(
                    (
                        instance.model_id
                        for instance in placed
                        if node.node_id in instance.node_ids
                        and instance.system_role is None
                        # A failed placement holds nothing the page can use.
                        and not instance.failed
                    ),
                    key=lambda model_id: (
                        model_id != requested_model,
                        model_id != default,
                    ),
                )
            )
            lanes.append(
                LaneReport(
                    node=node.friendly_name, backends=comfy[:4], placed_models=held[:4]
                )
            )
        if not lanes:
            reasons.append("no node advertises a video engine")
        lane_nodes = {node.node_id for node in nodes if video_lane(node) is not None}
        cataloged = {model.id for model in models}
        hosts = [
            instance
            for instance in placed
            if instance.model_id == default
            and instance.ready
            and instance.system_role is None
            and any(node_id in lane_nodes for node_id in instance.node_ids)
        ]
        placed_default = default in cataloged and bool(hosts)
        busy = any(instance.busy for instance in hosts)
        default_host: str | None = None
        for instance in hosts:
            for node in nodes:
                if node.node_id in instance.node_ids and node.node_id in lane_nodes:
                    default_host = node.friendly_name
                    break
            if default_host is not None:
                break
        if default is None:
            reasons.append("no video card to render on")
        elif default in unreadable:
            reasons.append(
                f"this Studio cannot read {default}'s card; update it from Plugins"
            )
        elif default not in cataloged:
            reasons.append(f"{default} is not in the catalog")
        elif not placed_default:
            # A placement that is not ready yet is coming up, not absent; one
            # whose runner failed is not coming up and needs the operator.
            unready = next(
                (
                    (node.friendly_name, instance.failed)
                    for instance in placed
                    if instance.model_id == default and instance.system_role is None
                    for node in nodes
                    if node.node_id in instance.node_ids and node.node_id in lane_nodes
                ),
                None,
            )
            reasons.append(
                f"{default} is not placed on a video engine"
                if unready is None
                else f"{default} failed to load on {unready[0]}; restart it in Skulk"
                if unready[1]
                else f"{default} is still loading on {unready[0]}"
            )
        # Each card is priced by what the host holding it has learned from
        # its own renders of it; a card placed nowhere carries no estimate.
        timings = self.timings.timings()
        speeds = {
            h3.id: card_speed(h3, nodes, placed, timings) for h3 in models if is_h3(h3)
        }
        # Apply one priority to all bounded card facts, so a later selection
        # retains both its engine controls and its quality presets.
        by_id = {item.id: item for item in models if is_h3(item) or is_ltx(item)}
        priority = dict.fromkeys(
            [
                requested_model,
                default,
                *(item.model_id for item in placed if item.ready),
                *by_id,
            ]
        )
        prioritized_models = [
            by_id[identifier]
            for identifier in priority
            if identifier is not None and identifier in by_id
        ]
        # A reference switches the card, so every H3 card the catalog lists
        # carries its own settings and the shot picks by the plan's model.
        qualities = tuple(
            option
            for h3 in prioritized_models
            if is_h3(h3)
            for option in quality_options(
                h3,
                speeds.get(h3.id),
                # A card's adapters are restricted to the modes it serves, so
                # a reference card must be asked about its own mode or it
                # reports nothing but the full schedule.
                first_mode(h3.video.modes),
            )
        )[:16]
        # The engine tier unfolds the preset of whichever card the shot is on,
        # so every H3 card carries its facts and its host's learned speed.
        # Keep the wire bound while always describing the chosen and default
        # cards. Alphabetical truncation hid later LTX variants behind H3 cards.
        engines = tuple(
            card_engine(item, speeds.get(item.id)) for item in prioritized_models[:8]
        )
        kept = lanes[:16]
        if default_host is not None and all(lane.node != default_host for lane in kept):
            # The lane bound must not drop the host the report names: the
            # page reads the default host's lane for its rendering state.
            named = next((lane for lane in lanes if lane.node == default_host), None)
            if named is not None:
                kept = [named, *kept[:15]]
        return ReadinessReport(
            ready=not reasons,
            api_reachable=True,
            video_models=video_models,
            unreadable_models=unreadable,
            lanes=tuple(kept),
            default_model=default,
            default_host=default_host,
            busy=busy,
            clip_seconds=next(
                (
                    (model.video.min_seconds, model.video.max_seconds)
                    for model in models
                    if model.id == default
                ),
                None,
            ),
            qualities=qualities,
            engines=engines,
            reasons=tuple(reasons)[:8],
        )

    def surfaces(self) -> tuple[SurfaceReport, ...]:
        """The Studio page while it serves; the ComfyUI link when configured."""
        page = self.server.url
        comfy = self.settings.comfy_url
        return (
            SurfaceReport(surface_id=STUDIO_SURFACE, ready=page is not None, url=page),
            SurfaceReport(surface_id=COMFY_SURFACE, ready=comfy is not None, url=comfy),
        )

    async def invoke(self, message: Invoke) -> Result:
        """Answer one owner-admitted call inside its remaining SDK deadline.

        Domain failures become bounded wire error codes so a bad invocation
        does not destroy other operation ownership. Long work returns a status
        envelope here; it continues in a runner after the call has returned.
        The direct operator HTTP path can carry a more descriptive refusal.
        """
        try:
            # Most of the budget, never more: the owner enforces it exactly.
            budget = min(message.remaining_seconds, self.manifest.bounds.call_seconds)
            async with asyncio.timeout(budget * 0.9):
                outcome_contract = await self._dispatch(message)
        except TimeoutError:
            # The owner's call budget is the bound; answering late would
            # invalidate the channel and restart the child.
            return Result(call_id=message.call_id, payload=None, error="timeout")
        except ValidationError:
            return Result(
                call_id=message.call_id, payload=None, error="invalid_payload"
            )
        except (
            PlanError,
            RenderRefused,
            RefineRefused,
            AssetRefused,
            ValueError,
            PermissionError,
            ApiError,
            OSError,
        ):
            return Result(call_id=message.call_id, payload=None, error="provider_error")
        except Exception:  # noqa: BLE001 - one bad call must not end the IPC loop
            # The render worker and every other call keep running; the owner
            # sees a typed failure for this call alone.
            return Result(call_id=message.call_id, payload=None, error="provider_error")
        if outcome_contract is None:
            return Result(
                call_id=message.call_id, payload=None, error="invalid_payload"
            )
        result = Result(
            call_id=message.call_id,
            payload=json.loads(outcome_contract.model_dump_json()),
            error=None,
        )
        if len(canonical(result)) > MAX_RESULT_BYTES:
            # Measured as the wire writes it (canonical, ASCII-escaped): a
            # reply that cannot fit the frame fails this call, never the loop.
            return Result(call_id=message.call_id, payload=None, error="provider_error")
        return result

    async def _dispatch(self, message: Invoke) -> Contract | None:
        """Route one call; ``None`` means an unknown descriptor."""
        if message.capability_id == RENDER_ID:
            call = OperationCall.model_validate(message.payload)
            await self._settled()
            # The owner admits every call under the manifest's governed
            # effect, so the child dispatches with effect authority; a
            # narrower authority arrives with the host contract, not here.
            return await self.service.dispatch(call, "effect")
        if message.capability_id == REFINE_ID:
            call = OperationCall.model_validate(message.payload)
            return await self.refine_service.dispatch(call, "effect")
        if message.capability_id == ASSETS_ID:
            return await self.assets_call(message.payload)
        if message.capability_id == TAKES_ID:
            await self._settled()
            return await self.takes_call(message.payload)
        if message.capability_id == PLAN_ID:
            return await self.plan(message.payload)
        if message.capability_id == READINESS_ID:
            return await self.readiness(
                ReadinessRequest.model_validate(message.payload).model
            )
        return None


async def run(startup: Startup, root: Path) -> None:
    """Handshake with the owner and serve unary messages until shutdown.

    The inherited descriptor carries startup; ``startup.socket`` carries the
    subsequent SDK control messages. They are different channels. ``Hello``
    binds this connection to the owner-provided identities, token and manifest.
    The SDK helpers encode/decode complete frames; do not write JSON directly
    to this stream or expose the token through an HTTP route.

    The control loop is serial; operation workers run alongside it. Streaming
    descriptors would require the SDK's additional stream lifecycle, which
    this child does not implement. The finalizer stops application tasks and
    closes the channel on normal shutdown or a fault.
    """
    studio = Studio(startup, root)
    reader, writer = await open_local_connection(startup.socket)
    try:
        await write_message(
            writer,
            Hello(
                host_id=startup.host_id,
                transport_node_id=startup.transport_id,
                capability_node_id=startup.node_id,
                bundle_id=startup.manifest.bundle_id,
                bundle_version=startup.manifest.bundle_version,
                token=startup.token,
                manifest_sha256=manifest_digest(startup.manifest),
            ),
        )
        await studio.start()
        while True:
            message = await read_message(reader)
            if isinstance(message, Shutdown):
                return
            if isinstance(message, Health):
                await write_message(
                    writer,
                    Health(nonce=message.nonce, ready=True, surfaces=studio.surfaces()),
                )
            elif isinstance(message, Invoke):
                await write_message(writer, await studio.invoke(message))
    finally:
        await studio.stop()
        writer.close()
        await writer.wait_closed()


def main() -> None:
    """Entry point named by the build spec, launched by the installed owner.

    ``--config-fd`` is an inherited open descriptor, not a path to a hand-written
    settings file. ``read_startup`` supplies the SDK's size/shape/descriptor
    checks. An ordinary direct launch without that owner record is not the
    development setup; use fixtures or the real owner integration instead.
    """
    parser = argparse.ArgumentParser()
    parser.add_argument("--config-fd", type=int, required=True)
    args = parser.parse_args()
    if sys.platform != "win32":
        import resource

        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    startup = read_startup(args.config_fd)
    asyncio.run(run(startup, Path.cwd() / DATA_DIRECTORY))


if __name__ == "__main__":
    main()
