# Skulk Video Studio

**Learn to build a Skulk capability by reading a complete application.**

Video Studio lets an operator write a shot, refine its prompt, review a render
plan, and generate MiniMax H3 or LTX-2.5 video on a Skulk fleet. It keeps finished
clips and reference media, offers a simple form and a node editor, and can follow
a clip, edit a clip, or regenerate a painted region of a take.

The first half of this guide is for people making video with the Studio. The
second half, from [New to capabilities?](#new-to-capabilities-start-here), is for
developers learning to build a Skulk capability from it.

[Get Video Studio](https://apps.foxlight.ai/capabilities/foxlight.video-studio/) ·
[Capability walkthrough](docs/capability-walkthrough.md) ·
[Developer setup](docs/development.md) · [Source provenance](docs/source-provenance.md)

![Compose a shot and review its render plan in Video Studio.](docs/images/compose.jpg)

*The Compose workspace. Screenshots show the application with sample content.*

## Make your first clip

You need a Skulk fleet with one host that can run a video card (see
[What runs where](#what-runs-where)). LTX-2.5 cards need Skulk 2.0.3 or later.

1. **Install the Studio.** In the Skulk dashboard, open **Plugins**, choose
   **Browse**, find **Skulk Video Studio** and choose **Install**. Review the
   permissions it asks for and enable it.
2. **Place a card.** Open the dashboard's model picker, choose
   `Lightricks/LTX-2.5-distilled-comfy-int8` and choose **Launch Model**. Skulk
   downloads the card (about 40 GB) and, on a host that has never rendered
   video, installs its video engine (about 7 GB) beside it. Wait until the
   card reads ready.
3. **Open the Studio.** On the **Plugins** page, open the Studio's **studio**
   surface. It opens on **Simple**, the form workspace; **Graph** shows the
   same shot as a node editor.
4. **Write and plan.** The model chip at the top names the card the shot uses;
   choose **LTX-2.5 · Distilled** if it does not. Write a prompt that describes
   the picture and the sound, for example *A lighthouse on a rocky coast at
   dusk. Waves break against the rocks; we hear the surf.*, then press
   **Plan**. The plan says the host, the length (5 s unless you set one) and
   the frame size. Once the host has rendered the same workflow at the same
   length and size on that card, with the engine and placement it has now, it
   also says how long it expects.
5. **Render.** Press **Render**. The take shows its progress and time left; a
   notice says when it finishes, and **Open** plays it. Every take is listed
   under **Renders**.

If the Studio refuses a plan, it says why under **Plan**, in one sentence that
names what to change.

### Then inpaint a clip

Inpainting regenerates a painted region of a clip, or the area around it on a
larger frame, and keeps the rest as the source shows it.

1. Place `Lightricks/LTX-2.5-distilled-inpaint-comfy-int8` as above and choose
   **LTX-2.5 · Inpaint and expand** in the Studio's model menu.
2. Set the workflow to **Inpaint or expand a clip** and pick the source clip
   from the library; with no clip there yet, choose **Add a source clip** to
   upload one. The source must run
   at 24 frames per second and last a whole number of seconds plus one frame
   (121 frames for 5 s); the Studio sets the shot's length from it.
3. Choose **Paint source mask** and paint what should change; white areas are
   regenerated. To widen the picture instead, choose **Keep source; expand
   canvas only** and set a larger frame.
4. Describe the result in the prompt, then **Plan** and **Render**.

## Video cards

A card is one model build Skulk can place. The Studio offers every video card
in the catalog that it can read, and names each by what it adds; a card it
cannot read (one a newer Skulk describes in ways this release does not know)
is named under **Settings → Models** instead.

| Card | Shown as | What it adds | Runs on | Download |
| --- | --- | --- | --- | --- |
| `Lightricks/LTX-2.5-distilled-comfy-int8` | LTX-2.5 · Distilled | Text, picture and keyframe video with sound, 1 to 20 s; source audio, retake, extend, scene prompts | ComfyUI on NVIDIA or AMD | 39.7 GB |
| `Lightricks/LTX-2.5-distilled-inpaint-comfy-int8` | LTX-2.5 · Inpaint and expand | Distilled, plus inpainting and canvas expansion | ComfyUI on NVIDIA or AMD | 41.0 GB |
| `Lightricks/LTX-2.5-distilled-motion-comfy-int8` | LTX-2.5 · Motion paths | Distilled, plus drawn motion paths | ComfyUI on NVIDIA or AMD | 40.0 GB |
| `Lightricks/LTX-2.5-distilled-union-comfy-int8` | LTX-2.5 · Union guides | Distilled, plus following a clip's pose, depth or edges | ComfyUI on NVIDIA or AMD | 43.7 GB |
| `Lightricks/LTX-2.5-distilled-dfr-comfy-int8` | LTX-2.5 · Detailing | Distilled, plus detailing with DFR and doubled frame rate | ComfyUI on NVIDIA or AMD | 40.3 GB |
| `Lightricks/LTX-2.5-dev-comfy-int8` | LTX-2.5 · Dev and high quality | The full dev model: guided two-stage and high-quality workflows, diffusion decoder, automatic length, retake, extend, scene prompts | ComfyUI on NVIDIA or AMD | 50.1 GB |
| `dgrauet/LTX-2.5-distilled-mlx-q4` | LTX-2.5 · Apple | Distilled on Apple silicon: text, picture and keyframe video with sound, source audio, retake, extend, scene prompts, automatic length | Apple silicon Mac | 28.8 GB |
| `Comfy-Org/MiniMax-H3-FL2VA-comfy-int8` | MiniMax H3 · Text and frames | Text and first/last-frame video with sound, 4 to 15 s | ComfyUI on NVIDIA or AMD | 42.5 GB |
| `Comfy-Org/MiniMax-H3-FL2VA-comfy-int8-encoders-int8` | MiniMax H3 · Text and frames, smaller encoders | The same, with INT8 text encoders | ComfyUI on NVIDIA or AMD | 51.5 GB |
| `Comfy-Org/MiniMax-H3-Ref2VA-comfy-int8` | MiniMax H3 · References | Video from up to 9 pictures, 3 clips and 3 sounds, 4 to 15 s | ComfyUI on NVIDIA or AMD | 42.5 GB |
| `Comfy-Org/MiniMax-H3-Ref2VA-comfy-int8-encoders-int8` | MiniMax H3 · References, smaller encoders | The same, with INT8 text encoders | ComfyUI on NVIDIA or AMD | 51.5 GB |

LTX-2.5 cards take at most 8 pictures, 1 clip and 1 sound per shot. The LTX
cards are published under the LTX-2.x Community License and the H3 cards under
the MiniMax Model License; the Studio's footer links the license of the card on
screen.

## What runs where

- **Skulk versions.** Studio **0.2.0 requires Skulk `>=2.0.3,<3`** and the
  matching SDK1 runtime. The compatible Skulk host is still a release candidate;
  use the Store's compatibility check before installing. The historical Studio
  0.1.x packages retain their original host requirements. Every LTX-2.5 card
  also requires Skulk 2.0.3.
- **One host per render.** Skulk places a video card on a single host and
  renders each take there; it does not split a render across machines. The
  host needs the memory the card's footprint takes, and Skulk only places a
  card where it fits.
- **ComfyUI hosts** (NVIDIA with CUDA, or AMD with ROCm) run every card in the
  table except the Apple one. Skulk installs the ComfyUI engine on demand.
- **Apple silicon** runs only `LTX-2.5 · Apple`, on Skulk's native
  `mlx_video` engine. It offers text, picture and keyframe video, source audio,
  retake, extend, scene prompts and automatic length. Inpainting, motion paths,
  Union guides and DFR detailing need a ComfyUI host.
- **Engine builds.** Each advanced workflow needs a video engine build that
  implements it, and a placed card keeps the build it was placed with. When a
  plan says the workflow needs a renderer the host's renderer does not have,
  update Skulk on that host if it is older, then reload the model in Skulk so
  its placement picks up the newer engine, and plan again. Updating alone
  leaves the placed card on its old engine.

## Working with takes

- **Render again** starts a new take of the same request with a new seed.
  **Same seed** repeats it with the same seed and settings, planned again
  against the fleet as it is now.
  **Edit in compose** brings the take's request back into the draft.
- **Sweeps.** Raise **Takes** above 1 before **Render** to start a seed sweep:
  the takes use consecutive seeds, and each is planned to the same card,
  canvas, length, settings, workflow and host as the reviewed plan. If the
  fleet changes so a later take would plan differently, the sweep stops
  there, says why, and the takes already started keep going. A sweep is grouped on the
  **Renders** page, where **Render sweep again** and **Cancel remaining** act on
  the whole group.
- **Keeping clips.** The Studio keeps the newest 32 finished clips on its host
  (the `keep_renders` setting) and removes older ones to make room. **Keep** on
  a take's page protects its clip; kept takes wear a **kept** tag. Up to 160
  takes can be kept at once; release one to keep another. A take whose clip
  was removed reads **clip removed**; **Same seed** renders it again.
- **Takes from before cards were recorded.** A take from an earlier release
  that did not record its card reads **card not recorded**. Reruns keep it on
  its own family; when that cannot be told, open it in compose and choose its
  card.
- **Deleting.** Deleting a take or a library file asks twice. A library file
  that takes use says how many; once it is deleted those takes cannot run
  again.

## Workflows in detail

Use **New render** in either Simple or Graph to start a fresh shot on the
selected model. It clears the prompt, references, settings and reviewed plan;
your library, saved takes, running jobs and workspace choice stay available.
The Renders page's **+ New render** tile does the same.

The selected card supplies the model name, license and available controls.
LTX uses its own workflow editor in both views, including the decoder,
guidance, source-audio, editing and scene-prompt options the card declares.
Rendering requires a compatible, ready placement. Advanced workflows also match
the renderer build recorded on each placed model; installing an engine update
on a node leaves existing placements attached to their recorded build.

HQ reads its own published base-step and guidance defaults. Changing workflows
clears incompatible sampler and step overrides. A plan that needs newer renderer
features explains the update before submission. Hardware qualification remains
scoped evidence; compatible untested GPUs remain eligible.

### Union guides

Cards carrying the Union adapter offer **Follow a clip · Union** in the LTX
workflow editor. Select a library video and an advertised edge, depth or pose
processor. For a prepared control map, explicitly check **Prepared Union guide**;
this bypasses preprocessing. Guide influence and adapter strength remain separate.
Union uses a fixed timeline, a canvas on a 128-pixel grid and an optional opening
image. It cannot combine source-audio, scene prompts or temporal editing in the
same shot. Switching to another workflow removes its control clip; **New render**
clears it along with the rest of the shot.

### Motion paths

Motion Track packs offer an opening-image picker and a path editor. Set each
path's start and end positions as canvas percentages, add up to 16 paths, then
choose **Use paths** to save the complete timeline. A filled marker is the start;
an outline is the end. You can also import detailed version-one JSON paths.
Changing duration requires saving paths for the new frame count. Path drafts clear
on **New render** or an explicit model change; saved path files stay in the library.
Motion Track uses one fixed eight-step stage with separate guide and adapter
influence. Its own allocation limits can require a shorter or smaller render.

### Inpainting and expansion

Inpainting packs offer **Inpaint or expand a clip**. Choose a source video,
paint a source-sized mask or select an image/silent mask video from the library,
and set an explicit canvas on the 64-pixel grid. Source left/top position the
complete clip without resizing or cropping. **Fit canvas around source** sets
the smallest aligned canvas; **Keep source; expand canvas only** creates a black
mask so only the added canvas is regenerated. An optional opening image must
cover the full output canvas. The plan checks the source's frame rate, length
and fit before anything is uploaded, and the renderer checks every source and
mask frame against the requested timeline. Inpainting uses eight base and two
refinement intervals. Source audio remains frozen context and is reconstructed
for audible output; muting omits the track. Blending and lossy encoding can
change unmasked pixels. **New render** clears all inpainting controls and inputs;
saved masks and clips remain in the library.

### Detailing with DFR

When the selected LTX pack offers **Detailing with DFR**, its spatial pass
carries generated detailing keyframes between stages. **Motion detail** can
select a temporal refinement pass only when the exact temporal upscaler is
present. This doubles frame density and playback FPS while preserving the motion
timeline and audio; the reviewed plan shows the resulting frames, FPS and
sampling stages. DFR uses a fixed clip length.

## About this repository

The goal is an application that is easy to use, capable of very good results,
and makes useful controls discoverable. This repository is also a worked
example of the **Skulk Capabilities SDK**: how a capability describes itself,
starts under supervision, exposes operations, survives restarts, and carries
its own UI in a signed release.

This part of the guide is for developers new to Skulk capabilities, regardless
of experience. Start with the concepts and runnable UI below; the walkthrough
and source comments explain the implementation in more depth.

## New to capabilities? Start here

A **capability** is a separately installed program that offers named actions
to Skulk. It runs in its own process. Skulk discovers the actions from a
**manifest**, and an **owner** starts, supervises, and communicates with the
program. This running program is called the **child** in the code.

A **descriptor** describes one action: its name, version, and the JSON shapes
it accepts and returns. A **surface** is an operator-facing entry point, such
as the URL of this app. A **durable operation** represents work that takes
longer than a single call: start it, then ask for its status or cancel it.

You do not need to learn video-model internals to learn these patterns.

1. **See the UI:** follow the no-hardware quick start below.
2. **Learn the lifecycle:** read the [capability walkthrough](docs/capability-walkthrough.md).
3. **Follow the implementation:** start at [contracts.py](src/foxlight_video_studio/contracts.py),
   then [child.py](src/foxlight_video_studio/child.py), then [render.py](src/foxlight_video_studio/render.py).
4. **Run the backend proofs:** follow the [development guide](docs/development.md).

## Try the UI without a fleet

This path needs this source checkout, Git, and **Node.js 22.13 or later in
the Node 22 line**. It does not need Python, the SDK, model weights, or a GPU.
If you already have this repository, start with the `cd` command.

```sh
git clone https://github.com/Foxlight-Foundation/skulk-video.git
cd skulk-video/web
node --version
npm exec --no -- node --version
npm ci --no-audit --no-fund
npm run storybook
```

Both version commands should report Node 22; a shell alias can select a
different Node from the one npm uses for scripts. Use your Node version
manager to select the version in [web/.node-version](web/.node-version).

Open **http://localhost:6007** and try these two stories:

- **Screens → Graph → Planned:** click the model node's LENGTH value to open
  its editor, then press Escape to close it and return focus.
- **Screens → Compose → Draft:** press Plan to enable Render, then edit the
  prompt and see the reviewed plan clear and Render become disabled.

Stories use demonstration data and partial clients. The two interactions
above are implemented; other stories may focus on visual states and omit
backend actions. No story submits a real render, and some media previews are
placeholders. Stop the server with Ctrl-C.

To validate the UI:

```sh
npm run check
npm run build-storybook
```

> **The authoring SDK and publisher tools are public under MIT.**
> `uv sync --frozen --no-dev --group author` installs the locked public author
> environment without Core, owner or kernel packages. Full contributor tests
> also install the separately distributed host runtime. No private repository
> token is needed. Studio 0.2.0 selects published SDK 1.0.4/tools 0.2.5 and the
> separately installed owner 0.18.3/kernel 0.7.2. Studio publication and the matching
> Skulk host release remain separate. See
> [the dependency boundary](docs/development.md#sdk-access-and-reproducibility).

## Who owns what?

```text
Skulk host ── managed capability adapter ── owner ── SDK IPC ── Studio child
                                                               │
                                  Browser ── Studio HTTP API ────┤
                                                               │
                                           Skulk HTTP API ◀─────┘
                                                 │
                                        placed H3 / chat model
```

**IPC** means inter-process communication: the local message channel between
the owner and the child. **Fleet** means the connected Skulk nodes. A model
is **placed** when Skulk has assigned it to an engine on a node; Studio needs
that placement to be ready before rendering.

| Layer | Responsibility |
| --- | --- |
| **Skulk** | Fleet discovery, model cards, placement, engine execution, and the public HTTP API. |
| **Authoring SDK** | Typed child/owner contracts, bounded local messages, protected storage helpers, durable-operation machinery, and serving helpers. |
| **Owner and publisher tooling** | Installation, release trust, runtime compatibility, supervision, and admission of governed calls. This host machinery is separate from the authoring interface. |
| **This capability** | Render planning, H3 and LTX rules, backend adapters, clip collection, reference assets, take marks, and the Studio UI. |

The production child imports `skulk_capability_sdk`; it imports neither
`skulk` nor the host package `skulk_capability_nodes`. It reads the catalog
and fleet over HTTP like another client. Integration tests import the host
packages because they test installation and supervision.

This **Studio 0.2.0 SDK1 release** requires **Skulk `>=2.0.3,<3`**.
Its authoring SDK is **1.0.4 / protocol 4**, with public build tools **0.2.5**
and separately installed owner **0.18.3**. The six governed descriptors and
runtime-two packaging remain unchanged by adopting SDK1.
Exact dependencies are in [pyproject.toml](pyproject.toml) and `uv.lock`;
[skulk-baseline.json](skulk-baseline.json) pins the accepted Skulk `dev` commit
used for source and installed compatibility checks. Changing either pin needs
its own review and acceptance run. The previous Store release retains its
original runtime requirements. The signed Studio 0.2.0 package is published in
[Apps](https://apps.foxlight.ai/capabilities/foxlight.video-studio/); the matching
Skulk host release remains separate. Opening this source repository does not
replace or re-sign an issued package.

## The six actions

Each descriptor currently uses unary calls: one request, one reply.
Long-running work uses the SDK's durable-operation envelope. Protocol 4 also
supports streaming, but this application does not implement a streaming child.

| Descriptor | What it teaches | Studio behavior |
| --- | --- | --- |
| `video.plan@1.0.0` | Resolve a typed request before expensive work. | Choose the card, mode, host, canvas, frames, adapter and engine settings; return a digest of the reviewed render. |
| `video.readiness@1.0.0` | Report external facts separately from process health. | Read the catalog and placement; explain what is available and missing. |
| `video.render@1.0.0` | Use `OperationJournal`, `OperationRunner`, and `OperationService` for long work. | Submit a Skulk job, observe it, request cancellation, and collect verified output. |
| `video.refine@1.0.0` | Reuse the operation interface with another adapter and recovery model. | Use a placed chat model and MiniMax's carried guides to rewrite intent. |
| `video.assets@1.0.0` | Group short actions behind a typed `op` field. | `list`, `import`, `take`, `label`, and `remove` reference assets. |
| `video.takes@1.0.0` | Separate application artifacts from operation history. | Keep a clip from pruning, release it, or delete its media. |

Readiness accepts an optional `model` identifier. Empty requests remain valid.
The bounded control report includes the requested card, the default card, and
ready placements before other catalog entries, so a later-listed variant keeps
its own controls. This query never downloads or places a model. The browser
requests its selected card on model changes and subsequent readiness refreshes.

Browser file upload is a separate ticket-scoped **`PUT /api/assets/upload`**
HTTP route. It writes into the same library but is not an `upload` descriptor
verb; a `video.assets` call with `op: "upload"` is invalid.

The durable-operation verbs are `start`, `status`, `cancel`, `list`, `log`,
and `plan`. The [walkthrough](docs/capability-walkthrough.md#follow-one-render)
follows a request through those layers and explains uncertain submissions.

## Find your way around

| Path | Read it to learn… |
| --- | --- |
| [`contracts.py`](src/foxlight_video_studio/contracts.py) | Strict models, descriptor generation, the manifest and declared bounds. |
| [`child.py`](src/foxlight_video_studio/child.py) | Startup, the SDK handshake, dispatch, workers, health and shutdown. |
| [`planning.py`](src/foxlight_video_studio/planning.py) | Pure application logic and the reviewed plan digest. |
| [`render.py`](src/foxlight_video_studio/render.py), [`refine.py`](src/foxlight_video_studio/refine.py) | Adapters connecting SDK operations to application work. |
| [`skulk_api.py`](src/foxlight_video_studio/skulk_api.py) | A bounded, typed HTTP boundary without importing Skulk. |
| [`assets.py`](src/foxlight_video_studio/assets.py), [`takes.py`](src/foxlight_video_studio/takes.py) | Capability-owned state outside the SDK journal. |
| [`server.py`](src/foxlight_video_studio/server.py), [`webapp.py`](src/foxlight_video_studio/webapp.py) | An app surface sharing the descriptor implementation. |
| [`web/`](web/README.md) | React components, generated API types and Zustand stores. |
| [`tests/`](tests/), [`integration/test_owner.py`](integration/test_owner.py) | Domain tests and a real publisher → installer → owner → child proof with a fake backend. |
| [`schemas/`](schemas/), [`tools/export_schemas.py`](tools/export_schemas.py) | Generated JSON contracts; regenerate rather than editing them. |
| [`capability.toml`](capability.toml), [`tools/pack_web.py`](tools/pack_web.py), [`packaging.py`](src/foxlight_video_studio/packaging.py) | Packaging the capability and built UI as a signed artifact. |

## Patterns to reuse, and boundaries to understand

**Reuse the boundaries:** generate descriptors from typed contracts, use the
SDK's authoring interface, put long work behind durable operations, distinguish
a known refusal from an uncertain submission, validate external replies, keep
blocking file work off the event loop, and test the packaged child under its
real owner. Share application services between UI and fabric calls.

**Adapt the policy:** Studio's H3 modes, sampler arithmetic, media parsers,
retention sizes, and UI conventions are application choices. Its single
worker per operation scope is a scheduling choice. Choose these for your
backend; do not copy them as requirements of the SDK.

**Understand the limits:**

- The child is a trusted operator application, not an OS sandbox or a
  multi-user internet service. Its ticket URL and same-origin checks do not
  supply user accounts, roles, or per-button approval. The page dispatches
  with operator effect authority; fabric calls arrive through owner admission.
- Studio sees placement but does not download, place or evict models. A real
  render needs an H3 or LTX card already ready on a compatible video engine;
  refinement needs a ready chat card. Installing Studio installs no model.
- A recovered render can observe a stored backend job ID. A rewrite's task
  lives in child memory and cannot resume after a restart. Journal durability
  does not make every backend recoverable or guarantee exactly-once effects.
- The refiner receives text and asset labels; it does not inspect reference
  pixels, audio or video. The graph edits a shot's structured request; it is
  not an unrestricted ComfyUI workflow editor.
- The app has no hosted MiniMax calls, embedded ComfyUI, multi-shot timeline,
  or audio-post workflow. Settings shows model, fleet and license facts;
  installation configuration is managed by the owner.
- Estimates describe learned host timings, not quality recommendations or
  completion guarantees. Fixture tests prove integration behavior, not video
  quality or performance on your hardware.

Read the [walkthrough's pattern guide](docs/capability-walkthrough.md#what-to-reuse)
before using this repository as a template.

## Run against Skulk, or build a release

Backend development needs Python 3.13+, `uv`, public package access,
and a POSIX environment for the local socket/process tests. The
[development guide](docs/development.md) provides setup, complete checks,
and the isolated owner proof. That proof uses no GPU and contacts no live fleet.

For live use, install and enable a signed Studio release using the owner
tooling supplied with your Skulk deployment. Open its reported **studio**
surface. The UI starts in Simple and remembers a per-browser choice of
Simple or Graph. The render host and browser can be different hosts, but the
browser must be able to reach the surface's advertised address.

For web development, `STUDIO_CHILD_URL` must be the running child's **whole
ticket URL**, including `/s/<ticket>/`. The Vite proxy handles its origin and
paths; this is different from the configured Skulk API base URL. See the
[web guide](web/README.md#use-a-running-child).

Before publishing, pack the web build with `tools/pack_web.py`. The publisher
validates the manifest against this source tree, then signs the artifact and
release contract. An issued release sequence is immutable: rebuilding the
same sequence creates a conflicting digest. The
[release explanation](docs/capability-walkthrough.md#packaging-and-trust)
separates the bundle, dependency wheels, publisher identity, and owner trust.

## More reading and notices

- [Capability walkthrough](docs/capability-walkthrough.md): lifecycle, SDK usage,
  request traces, reusable patterns, and limits.
- [Development guide](docs/development.md): reproducible checks and troubleshooting.
- [Studio implementation reference](docs/studio-reference.md): detailed behavior,
  configuration, storage, media collection and estimates.
- [Documentation index](docs/README.md): H3 background and historical design analysis.

**MiniMax H3** is the model name displayed in the application. The carried
prompt-writing guides retain their pinned upstream text and digests.
The model-material notice in [NOTICE](NOTICE) ships with the artifact and
is available from the app. The SDK has its own license; source access,
SDK licensing, and model-material notices are separate concerns.

## Keep a reference library

![Browse reference images, clips and audio in the Video Studio Library.](docs/images/library.jpg)

*The Library keeps reference images, clips and audio together. Follow the
operator guide above to attach them to a supported shot, or use the UI quick
start to explore the workspace without submitting a render.*

## Source license

Copyright 2026 FoxlightAI Inc. Foxlight-authored application source is licensed
under the [Apache License, Version 2.0](LICENSE).

The carried MiniMax prompt-writing guides and model materials retain their
upstream terms in [NOTICE](NOTICE). Instrument Sans and JetBrains Mono retain
their SIL Open Font License notices in `web/public/NOTICE-fonts.txt`. The Skulk
and Foxlight marks are trademarks; the source-code license does not grant
trademark rights.
