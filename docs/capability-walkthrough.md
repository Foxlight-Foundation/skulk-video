# A capability, from contract to running application

This walkthrough is for developers learning Skulk capabilities for the first
time. It follows real code in Video Studio rather than presenting a second,
smaller implementation that can drift from it. Runnable Python examples require
the [backend setup](development.md).

The authoring SDK and generic publisher tools are public under MIT. Here,
**authoring interface** means the `skulk_capability_sdk` modules the child
depends on. An author can build with the frozen public packages without
installing the owner or Skulk. The full contributor environment adds host
packages for integration tests; that does not make them child dependencies.

## The vocabulary

| Term | Meaning here |
| --- | --- |
| Capability | An independently installed program offering named actions to Skulk. |
| Child | The capability process supervised by an owner. |
| Owner | The host process that verifies installation, launches the child, admits calls and checks its health. |
| Manifest | The immutable contract of a bundle: identity, executable digest, descriptors, limits, settings and surfaces. |
| Descriptor | One named, versioned action with input/output schemas. Its qualified ID combines its name and semantic version. |
| Revision | A digest identifying a descriptor's contract. Changing a schema can change the revision without changing the action's semantic version. |
| Surface | An operator entry point declared by the manifest and reported by the child, such as the Studio URL. |
| Operation | Long work with a durable identity and the verbs `start`, `status`, `cancel`, `list`, `log`, and `plan`. |
| Scope | The namespace under which an operation service owns its records. Studio uses installed node ID plus qualified descriptor ID. |
| Model card | Catalog facts about a model: supported tasks, modes, limits, adapters, engine settings and notices. |
| Placement | Skulk's assignment of a model to one or more engines. Catalog presence alone does not mean ready to render. |

There are three different names worth keeping separate: `foxlight.video-studio`
is the **bundle**, `video.render@1.0.0` is an **action**, and an operation ID
identifies **one requested render**. A Skulk backend job ID is a fourth
identity; the render adapter records it as the operation's backend reference.

## Read the repository in this order

1. [contracts.py](../src/foxlight_video_studio/contracts.py): what the child promises.
2. [child.py](../src/foxlight_video_studio/child.py): how the process participates in the SDK lifecycle.
3. [planning.py](../src/foxlight_video_studio/planning.py) and
   [render.py](../src/foxlight_video_studio/render.py): what a render means and how it reaches Skulk.
4. [refine.py](../src/foxlight_video_studio/refine.py): the same SDK operation pattern with different recovery semantics.
5. [server.py](../src/foxlight_video_studio/server.py) and [web/README.md](../web/README.md): how a UI reaches the same application services.
6. [integration/test_owner.py](../integration/test_owner.py): the packaged proof of the whole boundary.

## Declare the contract

`contracts.py` subclasses the SDK's `Contract`, a Pydantic model configured
as immutable, strict, and closed to unexpected fields. **Pydantic** turns
Python type declarations and validators into both runtime validation and
JSON Schema, a language-neutral description of the accepted JSON.

`RenderRequest`, for example, accepts a prompt and optional shot settings.
Its validators express relationships between references and settings, rather
than leaving contradictory input for the engine to discover. `RenderPlan`
names the settings actually resolved; `RenderResult` describes collected
media rather than embedding a video in a reply.

After the SDK setup, this is a safe first Python experiment. It constructs a
contract locally; it neither connects to an owner nor submits work:

```sh
uv run python - <<'PY'
from foxlight_video_studio.contracts import RenderRequest, build_manifest

request = RenderRequest(prompt="A fox crosses a snowy meadow.", seed=7)
print(request.model_dump_json(exclude_none=True))

# Placeholders only: a publisher supplies and verifies the real artifact digest.
manifest = build_manifest(executable="bundle.pyz", executable_sha256="0" * 64)
print("protocol:", manifest.protocol)
print("actions:", [item.qualified_id for item in manifest.descriptors])
PY
```

`build_descriptors()` creates six descriptors. Short actions use `Descriptor`
directly. Render and refine use the SDK's `operation_descriptor()`, which
wraps the application's input/result schemas in the standard operation
interface. That lets clients use the same status/list/cancel behavior for
very different kinds of long work.

`build_manifest()` adds bundle identity, the exact executable digest,
settings, link surfaces, bounds, and governed effect policy. The host does
not discover permissions by inspecting your Python functions: declare the
contract it must enforce.

**Pattern to follow:** generate the signed manifest and client schemas from
one contract source. `packaging.validate_manifest()` compares a proposed
manifest with exactly what this source generates before signing.

**An easy trap:** Pydantic includes model docstrings and field descriptions
in JSON Schema. Editing that prose can change descriptor revisions. Teaching
comments outside those schema descriptions do not alter the contract. If you
intentionally change a contract, export the schemas and regenerate the web
API types together; see [development.md](development.md#change-a-contract).

### Several bounds govern different things

| Bound at this pin | What it constrains |
| --- | --- |
| SDK manifest: 8 descriptors, 4 surfaces | How many actions and entry points one bundle declares. Studio uses 6 and 2. |
| SDK manifest encoding: 128 KiB | Size of the signed manifest, including schemas. |
| Unary wire frame: 64 KiB | One control-channel message. Small typed replies belong here; video bytes do not. |
| Studio call budget: 20 seconds | One owner invocation. The SDK allows a ceiling of 30 seconds. |
| Operation result: 8 KiB | The SDK journal's encoded final result, smaller than the whole wire frame. |
| Studio operation bounds | Up to 8 queued operations per journal, 24-hour maximum runtime, 256 retained display records, bounded logs. |

These are distinct constraints. A 24-hour render cannot occupy a 20-second
call, and a 64 KiB wire frame does not mean an 8 KiB operation result may grow
to 64 KiB. Asset listings and large refinement text need their own bounds too.
Constants and executable checks live in the pinned SDK and this repository;
recheck them when advancing the pin.

## Start under the owner

Read `child.main()` and `child.run()` as a pair:

1. The owner launches the approved executable with `--config-fd` naming an
   inherited file descriptor. A **file descriptor** is a process-local handle
   to an open file or channel; it is not a filename.
2. `storage.read_startup()` reads and validates the bounded `Startup` record
   from that descriptor. It includes the manifest, installed node and host
   identities, ordinary configuration, a local socket path and a handshake
   token. The token does not belong in command-line arguments or logs.
3. `Studio` validates its settings and creates capability-owned state under
   `video-studio/` in the working directory supplied by the owner.
4. `run()` connects to `Startup.socket`, a local Unix-domain socket. It sends
   `Hello` through `wire.write_message()`, including the token, identities,
   bundle version and `manifest_digest()`.
5. `Studio.start()` starts the two operation runners, page server and
   maintenance tasks. The control loop then reads SDK messages with
   `wire.read_message()`.
6. `Health` receives a nonce-matched response with current surface reports.
   `Invoke` goes through application dispatch and receives a typed `Result`.
   `Shutdown` exits through cleanup: stop tasks, workers and page server,
   close the API client and socket.

**Pattern to follow:** accept startup authority from the owner, use SDK
framing and canonical serialization, honor the caller's remaining deadline,
and clean up in `finally`. Do not invent a second launch configuration format
or write unframed JSON to the socket.

**Studio-specific choice:** the control loop handles one invocation at a
time; long render work lives in an operation runner beside that loop. The
HTTP server uses handler threads and hands async application calls to the
child's event loop. This is not a generic concurrency recipe for every kind
of capability.

**Health is not rendering readiness.** A healthy child can have a working
page and control channel while no H3 model is placed. `video.readiness` asks
Skulk about that dependency explicitly. Surface readiness says the URL is
available, not that the engine can produce a clip.

### What the child imports from the SDK

| Module | Used for | Where to follow it |
| --- | --- | --- |
| `contracts` | Startup, messages, manifests, descriptors, bounds, surfaces, canonical encoding and manifest digest. | `contracts.py`, `child.py`, `packaging.py` |
| `wire` | Bounded control-message encoding/decoding. | `child.run()` |
| `storage` | Bounded inherited startup, owner-only directories and atomic private-file writes. | `child.py`, `assets.py`, `refine.py` |
| `operations` | Operation envelopes, descriptor helper, reservation journal, runner, logs and authority-aware verb dispatch. | `child.py`, `render.py`, `refine.py`, `thumbnails.py` |
| `serving` | Host-provided advertised address and admission of loopback/tailnet peers. | `Studio.start()` |

The pinned SDK also exposes `database` and `streams`. Studio does not use
those directly as application APIs. Protocol 4 supports server, client and
bidirectional streaming; this child declares only unary descriptors and
uses operation polling. Do not infer an SDK-wide streaming limitation from
this example.

## Follow one render

Imagine a caller asking for a fox in snow with seed 7.

### 1. Resolve the shot

`Studio.plan()` parses `RenderRequest`, picks a seed if the caller omitted
one, completes a blank canvas from an attached keyframe when appropriate,
and fetches catalog/placement facts through `SkulkApi`.

`planning.plan_render()` is pure once those facts are supplied: it reads no
network or disk. It chooses a supported mode, card, adapter, size on the
card's pixel grid, frames on the card's frame grid, ready host, and engine
settings. A picture, content reference, followed clip and painted mask play
different roles; that is H3 domain logic, not SDK behavior.

The planner hashes the resolved render plus prompt and reference identities
into `plan_digest`. Sources of defaults, explanatory warnings and changing
time estimates are excluded when they do not change the render itself.

The direct `video.plan` descriptor returns `RenderPlan`. The durable render
route also accepts a `plan` verb: `Studio._plan_operation()` wraps that plan
in the SDK's `OperationPlan`, including completed start input with the
chosen seed and digest. Use its `input` for the next step, rather than
forgetting a choice the plan made.

Conceptually, the operation exchange begins with this JSON:

```json
{
  "op": "plan",
  "input": {"prompt": "A fox crosses a snowy meadow.", "seed": 7}
}
```

These envelopes are illustrations of descriptor inputs, not HTTP commands
you can send without an installed owner or the child's ticket URL.

### 2. Reserve an operation

A `start` wraps the completed request from review:

```json
{
  "op": "start",
  "operation_id": "example-take-001",
  "input": {
    "prompt": "A fox crosses a snowy meadow.",
    "seed": 7,
    "plan_digest": "<the actual 64-character digest returned by plan>"
  }
}
```

The digest placeholder above is intentionally not a valid request. Substitute
the actual plan output, preferably by passing the returned input object.

`OperationService.dispatch()` checks authority and calls
`OperationJournal.reserve()`. Reservation binds the operation ID and input
digest under the service's scope before a worker sends anything. A repeated
ID with the same input retrieves the existing operation; changing that ID's
input is refused. Replay reservations outlive pruned display rows.

When no operation ID is supplied, the SDK derives one from the scoped input
digest. Studio's UI supplies a new ID for each deliberate new take, including
reruns with the same seed. **Idempotency**—retrying the same request without
starting another effect—and **a new take** are different intentions.

The start reply records a queued operation. It is an acknowledgement of
reservation, not evidence that a video has rendered.

### 3. Submit through the adapter

`OperationRunner` owns queue processing and the operation state machine.
`SkulkRenderAdapter` owns the backend work. Its interface is deliberately small:

| Method | Adapter responsibility |
| --- | --- |
| `submit(operation_id, payload)` | Validate/resolve input, submit one backend job, return its stable reference. |
| `observe(reference)` | Return `(state, progress, stage, result, error)` from backend truth. |
| `cancel(reference)` | Ask the backend to stop the known job. |

Before submission, `_prepare()` fetches current facts and resolves the plan
again. When `request.plan_digest` is supplied, it refuses a mismatch. It
reads referenced bytes off the event loop, checks their digests, and freezes
those bytes for the upload. The HTTP create call is `POST /v1/videos`; files
make it multipart. The returned Skulk job ID becomes `backend_reference`.

**Pattern to follow:** resolve what will actually execute, bind review to
those inputs, then verify media against the reviewed content identities.

**Limits of this review:** Studio accepts starts without `plan_digest` for
callers that do not request plan binding. A digest is an agreement check,
not a signature, human approval or permission grant. The operation plan's
`expires_at` informs a caller's review; the render adapter does not enforce
that timestamp as authorization. A capability needing mandatory approval or
expiry must implement and test that requirement at its actual authority
boundary.

### 4. Preserve uncertainty instead of replaying

The SDK records submission as `uncertain` before it enters `submit()`, then
as `accepted` once it has durably stored the backend reference.

- A `SubmissionRefused` means there is definite evidence that no job was
  accepted. Studio raises it for invalid inputs, failures before send, and a
  definite HTTP rejection.
- A timeout or disconnect during create may mean Skulk accepted the job but
  its reply was lost. It is not safe to submit again simply because the
  caller did not receive a job ID.
- An accepted job survives child restart as an interrupted record with a
  reference that the runner can observe. An uncertain create without a
  reference remains outstanding; Studio cannot invent the missing identity.

**Pattern to follow:** make your backend's idempotency and reconciliation
abilities explicit. The journal prevents ordinary replay; it cannot turn
an arbitrary external API into an exactly-once service.

### 5. Observe, collect, and report

The adapter calls `GET /v1/videos/{job_id}` and converts the backend's state
into SDK operation state. It does not declare an unknown state finished.
Progress is normalized to 0–1, and operator errors are bounded.

Before reporting success, `_collect()` downloads the clip and any
verifiable thumbnail into the capability's own storage, checks reported
SHA-256 digests, applies retention, and records timing evidence. A bounded
collection failure becomes an explicit failure; a successful backend render
alone is not a successful Studio take if its output cannot be collected.

Media is served from the Studio HTTP surface, with Range requests for
playback. **Range** means the browser can request only part of a file. The
operation reply carries paths, digests and media facts, not all video bytes.

### 6. Cancel and recover

`cancel` requests cancellation through the service/runner. An accepted cancel
is not proof the backend stopped: the runner continues observing until a
terminal state is reported. The configured runtime bound also requests
cancellation. If the backend stops answering, an overdue accepted operation
can remain interrupted/outstanding rather than being falsely called stopped.

Changing the child process or settings does not terminate the H3 engine or
delete model placements. Those resources belong to Skulk.

## Refinement uses the same pattern, with a different limit

`ChatRefineAdapter` uses the same `submit`/`observe`/`cancel` interface and its
own journal/runner. It chooses an already-ready chat card, selects the carried
MiniMax prompt guide, labels references, checks the available context budget,
and sends `POST /v1/chat/completions`.

The completion is an asyncio task owned by this child. Its backend reference
names that in-memory task, not a remotely recoverable chat job. After restart
it cannot resume or replay the rewrite. Keeping its status in SQLite still
helps explain what happened, but does not restore a lost coroutine.

The reply is cleaned and checked for guide sections. The whole prompt lives
in a bounded file; a journal result may contain a shorter version because of
its 8 KiB result limit. Missing guide sections produce warnings, not a
semantic proof that the model followed instructions.

The refiner sees the intent and **reference labels**, not media contents.
A capability that needs image/audio/video understanding needs a suitable
backend and a real multimodal contract. Do not infer that behavior from a
list of attachments.

## Interface with Skulk through HTTP

[skulk_api.py](../src/foxlight_video_studio/skulk_api.py) is this application's
HTTP adapter, not an SDK API client. It projects only the fields Studio needs
and ignores unknown response fields while validating known ones strictly.

Workflow and decoder names on the read side are bounded strings. A newer Core
may advertise names or workflow defaults that this Studio does not implement;
Studio retains that metadata without offering those workflows or rejecting the
other cards. Defaults for implemented workflows still receive strict validation.
Request contracts remain closed to unknown choices. Completed-job reads also
retain unfamiliar engine names so older clients can still display their history.

Union uses `union_control` plus a `control` reference to an actual library video.
The planner checks the selected adapter, the placement's exact issued feature
build, a 128-pixel canvas grid and fixed duration before submission. Its optional
opening image retains the `first_frame` role. Prepared maps require an explicit
`preprocessed` choice and bypass processor requirements. Ordinary videos require
the corresponding advertised processor. H3's ControlNet fields are never sent for
this workflow. History retains these choices; a new shot clears them. None of
these checks turns hardware qualification records into an execution allowlist.

Motion Track uses `motion_tracks` for the two influence settings, plus an
opening image and a separate `motion_tracks` asset reference. The latter becomes
the `motion_track_data` multipart part. The library accepts only validated,
bounded path JSON as `kind: data`; arbitrary JSON and unknown properties are
refused. Its authenticated media URL returns `application/json` with `nosniff`.
Neither raw coordinates nor encoded media enter the operation parameters.
The adapter re-hashes the saved asset, checks its full timeline against the plan,
and refuses malformed or mismatched paths before creating a remote job.

The [complete example path](examples/motion-path-v1.json) contains 25 positions
for one path, moving from 25% to 75% horizontally over a one-second, 24 fps shot.
It can be imported as written. Its top-level fields are `version: 1`,
`frame_count: 25` and `tracks`, an array of complete paths.

Coordinates are finite values from zero to one, measured left to right and top to
bottom on the final canvas. Every path must cover the entire 8n+1 timeline, there
may be at most 16 paths, and the encoded file may be at most 4 MiB. The Studio
editor expands straight endpoint pairs to that full timeline; imported detailed
paths are validated without interpolation. Saving uses the ordinary asset route.
A late upload can remain in the library but cannot attach itself to a different
shot or to a shot edited during the upload. Browser path drafts are temporary,
separate from saved assets and the durable request.

| Route | Used for |
| --- | --- |
| `GET /v1/models` | Video/chat cards, supported modes, limits and engine facts. |
| `GET /state` | Node identities, engines, placement, readiness, chat context and advertised addresses. |
| `POST /v1/videos` | Submit a render, with multipart references when present. |
| `GET /v1/videos/{id}` | Observe the known job. |
| `POST /v1/videos/{id}/cancel` | Request cancellation. |
| `GET /v1/videos/{id}/content` | Fetch video/thumbnail content with integrity checks. |
| `POST /v1/chat/completions` | Perform a text rewrite through a placed chat card. |

Catalog reads, JSON responses, chat replies, uploads and downloads are bounded.
Temporary downloads are checked before publishing their final filenames.
The client uses explicit timeouts and does not automatically retry an
ambiguous create. Application-specific retry/reconciliation stays in the
adapter and operation runner.

**Pattern to follow:** depend on a documented host interface and a pinned
compatibility baseline. Importing core engine objects into the child would
couple the artifact to Skulk's internal process state and defeat the boundary.

**Studio's limit:** readiness observes. The child does not call model
placement or deletion endpoints. `tools/qualify.py` is a separate operator
harness that can change placements when explicitly requested; it is not
packed as part of the capability and is not a first-run installer.

## Offer a UI without a second implementation

The manifest declares two `link` surfaces: `studio` and `comfy`. A link means
the browser reaches that address directly; there is no platform proxy hiding
an unreachable host. `Studio.surfaces()` reports readiness and URLs on health
replies.

The child owns an ephemeral HTTP port and a ticket path, `/s/<ticket>/`.
`server.py` serves the packed app, routes API calls, streams uploads and
serves retained media. JSON application calls are handed to `Studio.local()`,
which uses the same planner, operation services and asset/take logic as
descriptor calls. Browser uploads instead stream through the handler to the
same `AssetLibrary` via `PUT /api/assets/upload`; `upload` is not a
`video.assets` descriptor verb. A descriptor import names an absolute path on
the capability host, while this HTTP upload carries the browser file bytes.
The React app uses generated contract types and stores fed by its typed client;
components do not fetch Skulk directly.

### Authority differs between the two entry points

The owner admits fabric calls under the manifest's governed effect policy.
The local page is an operator surface: after its ticket, peer and origin
checks, `Studio.local()` dispatches operation verbs with `"effect"` authority.
It does not route each click through owner approval.

**Pattern to follow:** make the authority at each entry point explicit.
Reuse application behavior, but do not assume reuse of code means reuse of
an approval path. An app with multiple users, roles, or internet exposure
needs an appropriate authentication/admission design; this example does not
supply one.

### Serving reach is application policy

For `page_reach="fabric"` with `Startup.serve_host`, Studio uses SDK serving
helpers and binds loopback plus the provided tailnet address. If that address
is not ready yet, it retries while serving loopback. Callers must be on
loopback or the allowed tailnet.

Without a supplied serve address, the fallback binds all interfaces and
selects an advertised tailnet/LAN address from `/state`. Explicit host settings
also bind all interfaces; `loopback` binds only 127.0.0.1. These modes have
different reach and peer policy. Neither the name `fabric` nor choosing a LAN
link is an authentication system.

The optional `comfy` surface is a configured link to the render host's own
ComfyUI. It is not embedded or proxied, and a loopback-only engine URL is not
reachable from an unrelated browser.

## Keep application state separate from the journal

| State | Owner and purpose |
| --- | --- |
| `operations.sqlite3`, `refinements.sqlite3`, `logs/` | SDK operation records, reservations and bounded logs in capability-selected paths/scopes. |
| `renders/` | Verified retained clips and thumbnails; application retention policy. |
| `assets/`, `labels.json` | Content-addressed reference files and operator names. |
| `takes.json` | Keep/delete marks, mapping operation IDs to backend job IDs. |
| `refinements/` | Whole rewritten prompts, larger than an operation result may hold. |
| `timings.json` | Bounded learned timing samples, attributed to a host/card. |
| Browser storage | Draft shot and workspace convenience; the reviewed plan is deliberately not persisted. |

The SDK's `secure_directory()` and `atomic_private()` provide protected
storage primitives. They do not select your data model, back up files,
replicate state, or sandbox the child from other same-user processes.

Studio's `history.py` directly migrates an earlier journal layout and log
naming scheme. It is a compatibility repair for this application's history,
not the normal way to use `OperationJournal`. New capabilities should use the
journal's supported methods and stable scopes; a direct SQL migration needs
its own compatibility proof at an exact SDK pin.

Keeping a take protects its **media** from Studio's clip pruner. It does not
pin the SDK's display record indefinitely or make the file a replicated
backup. Thumbnail backfill similarly repairs old collected artifacts rather
than rerunning their renders.

## Packaging and trust

[capability.toml](../capability.toml) names the capability package/root,
entry module and manifest validator. The publisher checks that the resolved
source belongs to that root; a bundle should not accidentally capture some
other checkout on the Python import path.

`tools/pack_web.py` builds the React app, copies its assets into the package,
and generates the spec's `[data_files]` mapping. `webapp.py` reads those files
through `importlib.resources`, which works inside the archive. A build without
packed assets says the app is missing; it does not silently substitute a
less capable page.

At this SDK pin the archive contains **the capability**, not either SDK
package, host launchers, Skulk source, another capability or model weights.
The dependency/runtime wheels supply the authoring SDK and the host tooling.
The owner and management entry points come from the host wheel. A v2 isolated
runtime needs a complete protected wheelhouse matching its signed runtime
inventory, including the wheel declaring those launchers.

The publisher's signature binds the artifact and release metadata, including
compatibility and permissions. Installation verifies publisher trust,
sequence/digest history, host compatibility and bytes before activation; the
owner verifies the activation again before launch. A signature from a newly
invented key is not automatically trusted by someone else's owner.

**Pattern to follow:** use the publisher/installer's trust and compatibility
checks and test the actual archive. Do not equate `python child.py` working
in your checkout with a deployable capability.

**Release rule:** never rebuild an issued `(bundle ID, sequence)` with different
bytes. Bundle semantic version, descriptor semantic version, descriptor
revision and release sequence are different identities. Comment-only source
changes still change artifact bytes if rebuilt and published.

[The development guide](development.md#understand-release-tooling) explains
how to inspect the real commands without creating a production release.

## What to reuse

| Follow this pattern | Why | Where the example stops |
| --- | --- | --- |
| Generate contracts from strict typed models. | The child, publisher and clients agree on the shape. | Validators must match your own domain; source comments and schema descriptions have different release effects. |
| Use inherited startup and SDK wire helpers. | Identities, deadlines and framing follow one host contract. | This child handles unary messages only. Streaming needs its own lifecycle and media-channel implementation. |
| Use scoped durable operations for long work. | Reservation precedes effects; status and cancellation stay available. | Backend recovery/idempotency must be designed; SQLite cannot recover a missing remote job ID. |
| Re-plan and verify referenced bytes before submission. | What executes can be compared with what was reviewed. | Plan binding is optional here and is not a permission grant. |
| Preserve known refusal versus uncertainty. | A retry cannot accidentally duplicate expensive work. | Some uncertainties remain outstanding for operator/backend reconciliation. |
| Observe cancellation until the backend confirms it. | An acknowledged request is not evidence that work stopped. | A backend outage prevents a guaranteed immediate stop. |
| Keep domain planning pure and HTTP replies typed/bounded. | Test rules without hardware and isolate API compatibility. | Host API facts still need a live compatibility baseline. |
| Share services across descriptor and UI routes. | Two front doors do not create two implementations. | Their authority must be separately understood and tested. |
| Collect output before success, separate media from history. | A finished take stays usable beyond backend retention. | Local retention is not replication, backup or unlimited archival storage. |
| Test publisher → installer → owner → child. | Packaging and supervision mistakes become visible. | The fake backend does not establish render quality, real-engine performance or fresh-host provisioning. |

## Features this example does not teach

Studio does not implement provider credentials/OAuth, caller-specific user
roles, streaming inference, arbitrary engine workflows, automatic model
provisioning, multi-shot editing, localization, or a general plugin-host
sandbox. Its frontend uses this repository's conventions; the SDK does not
require React, Zustand, styled-components, or even a UI.

Its H3 qualification plan and gap register are historical analysis, not a
promise that every listed control has been perceptually qualified or that
every old gap remains open. Read current code and
[the documentation index](README.md) before treating them as a backlog.

The best starting template for your own capability is the contract/lifecycle/
adapter separation—not a wholesale copy of the H3 application.
