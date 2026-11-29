# Studio implementation reference

For concepts and reusable patterns, start with the [README](../README.md)
and [capability walkthrough](capability-walkthrough.md).

The MiniMax H3 and LTX-2.5 capability child: `src/foxlight_video_studio/`,
bundle `foxlight.video-studio`, packaged with
`capability-build --spec capability.toml` and started by the owner like
every other child (`--config-fd`, startup on an inherited descriptor, wire
protocol 4). It imports nothing from Skulk. "MiniMax H3" is the display name
the model license requires in a product UI; every operator-facing projection
carries it. The selected model's own name and license label accompany its shots.

## LTX workflows

Studio reads `family`, `video` and `license` from `/v1/models`. Readiness
projects supported H3 and LTX cards into `engines`, with per-card duration
limits, canvas rules, pipeline/decoder mode restrictions, stage intervals,
guidance defaults and source-workflow capabilities. GPU lanes are
`comfy-cuda`, `comfy-rocm` and `mlx_video-metal`. An untested compatible host
may render; this app does not turn benchmark coverage into a hardware gate.
The child never installs a renderer or places a model. Skulk owns on-demand
installation of published engine wheels and single-host resource admission.

`RenderRequest` and its reviewed plan carry `pipeline`, `decoder`,
`negative_prompt`, `guidance` (`video_cfg`, `audio_cfg`, `stg_scale`,
`modality_scale`), `generated_keyframe_interval`, `duration` (`fixed` or
`auto`) and `duration_min_seconds`. Only choices published for the selected
card and mode are accepted. Native LTX publishes no explicit sampler list:
Studio omits the sampler and scheduler instead of supplying H3 defaults.
Distilled generation fixes the base input at 8 steps and refines over 3
further intervals; these are separate from the reported total sampling steps.

`audio_conditioning.start_seconds` selects a segment of exactly one audio
`reference` attachment, with optional image anchors. `editing` selects
`retake` or `extend` and exactly one video `source` attachment (the multipart
field is `source_video`). Retake requires ordered `start_seconds` and
`end_seconds`, with `regenerate_audio` controlling audio preservation.
Extension uses total output duration and accepts no retake region. Editing
requires an explicit source-matching canvas. `prompt_relay.segments` holds
two to eight local prompts and positive relative lengths. Source workflows
cannot combine with scene prompts, automatic duration or generated keyframes.
All these controls bind the reviewed plan digest. Multipart object fields
are encoded as JSON, and uploaded bytes remain digest-verified and bounded.

`inpainting` selects the separate `inpaint` pipeline and `ref2va` mode. Integer
`left`/`top` offsets default to zero and are bounded to 4095. Exactly one video
`source`, one image/video `mask`, and an optional full-canvas image `first_frame`
are accepted. The source retains its measured dimensions; its entire timeline
must match the requested frame grid and FPS. Mask images broadcast, while mask
videos must be silent and match the complete source timeline. White red-channel
mask pixels and the output canvas outside the placed source are regenerated.
The explicit canvas has 128–4096-pixel edges on a 64-pixel grid, within card
bounds. Worker-side complete decoding establishes the actual media facts before
full graph allocations; a browser preview is advisory. Both sampling stages
freeze source audio, whose VAE reconstruction is the optional output track.
The fixed eight-plus-two recipe cannot combine temporal editing, other steering
controls, automatic duration, generated keyframes or diffusion decoding. Its
selected placement must advertise the exact issued `inpaint` engine feature.
An older wheel is refused even when a newer overlay exists on the same host.
Canvas offsets bind the plan digest and exact-workflow timing key. Pending mask
encoding/uploads cannot attach to a new shot or a changed source. Studio's
inpainting editor owns these controls; H3 ControlNet strengths never accompany
them.

Both Studio views expose the same workflow editor. Selecting another model
resets model-specific settings. LTX accepts natural-language visual and sound
descriptions; H3's prompt-refinement guide is offered only on H3 shots. H3's
existing presets, structural controls and packaged NOTICE remain available.

LTX estimates use median total times for an exact workflow, geometry, card,
stable host installation and installed engine build. During observation,
Studio resolves the actual `VideoGeneration` task to its bound single-host
shard, including memory settings; a later placement cannot identify a
finished job. Missing or changed task evidence yields no timing sample.
An adapter restart may therefore lose a sample, while retaining the take.
Unmeasured contexts have no estimate. A same-seed rerun that ComfyUI answers
from its cache samples nothing and records no timing. A Union render's key
includes its guide and whether the guide was prepared. H3 timing records and
its scaling law are never used to price LTX. Estimates remain descriptive and outside the
plan digest.

## What it does

- `video.plan@1.0.0` (read): resolves a render request against the video
  cards the host Skulk lists on `GET /v1/models` (their `video` and
  `license` sections) and the fleet on `GET /state`: mode (explicit or
  derived from the references), card (the request's, the configured default,
  or the first MiniMax H3 card serving the mode), adapter and step schedule
  (the fewest-step adapter for the mode unless one is named; an adapter
  another card offers but this one does not for the mode, the keyframe
  card's turbo carried into a reference shot, is dropped with its step count,
  the card's own chosen, and the plan's warnings say so), canvas (an
  explicit size, or the requested ratio at the card's trained short edge, or
  at the studio's draft edge of 480 when the request asks for
  `canvas: "draft"`, on the card's grid and pixel budget), frame count on the card's frame grid, the
  render host and its lane when the card is placed, the guide a `control`
  clip gives (an ordinary clip whose motion or structure the render follows:
  `control_kind` pose, depth, or edges from the card's published `guides`,
  the card's `default_guide` when omitted, with `control_strength`,
  `control_start` and `control_end`; a control clip never decides the mode,
  and a guide the card cannot derive for the mode is refused with the ones it
  can), a region to regenerate (a `mask` picture or clip whose white marks
  it, over the `source` clip it is cut from, which is read only behind a
  mask; the same strength and window apply, no guide is derived, and a card
  whose host publishes no ControlNet refuses it), and a wall-clock estimate
  learned from that host's own finished renders of the card (none before its
  first; see "Render estimates" below). Before anything is uploaded, the plan
  checks what Core would refuse on the host: an LTX source clip's frame rate,
  frame count and size against the output, an inpainting source's fit and its
  opening image's size, motion paths against the output frames, the card's
  reference limits (pictures, clips and sounds, counted as Core counts them),
  keyframes that would land on one frame (on the base stage's grid under
  temporal x2), and a sampler a workflow does not use. Each refusal is one
  sentence naming what to change. Returns a plan digest; the estimate is
  descriptive and outside it, since it moves as renders finish.
- `video.render@1.0.0` (durable operation): `start` reserves the operation in
  the SQLite journal under the installed node and descriptor scope, and the
  single worker plans again, posts one `POST /v1/videos` job (multipart when
  references are attached), and records the job id as the backend reference;
  `status` mirrors the job; `cancel` posts the job's cancel and keeps
  observing until the API says it stopped; a completed clip and its thumbnail
  are fetched into the studio's own root so playback outlives the API node's
  content window; `list`, `log`, and `plan` are the generic verbs. A restart
  marks in-flight rows interrupted and reconciles them through the stored
  job id; nothing is resubmitted. At start the child fills in the stills of
  takes recorded without one, for clips rendered before the host API published
  the thumbnail's digest: each is fetched and verified the way a render's own
  still is, written beside the clip, and named in the take's record. A take
  listing waits for that first pass, bounded at ten seconds, which is what
  keeps the page from reading a record the sweep is about to amend on an
  ordinary restart. It is a first-pass wait and not a guarantee: a pass that
  cannot reach the host API returns at once and the listing is released, so
  takes filled by the retries behind it show their still on the next load. A
  take whose clip has been pruned, whose job the API no longer holds, or that
  the operator has deleted is left alone.
- `video.readiness@1.0.0` (read): whether the API answers, which video cards
  the catalog lists, which nodes advertise a video engine lane (`comfy-cuda`,
  `comfy-rocm` or `mlx_video-metal`) and what they hold, and whether the
  default card is placed; reasons otherwise. A video card this release cannot
  read (a newer Core describing it in ways this Studio does not know) is
  skipped and named in `unreadable_models`, so it cannot take every other
  card's plans and renders down with it; Settings names it too. It also carries
  the qualities each H3 card can render: its adapters cheapest first, then its
  full step schedule, each naming the adapter and step count that reaches it.
  A card's settings carry an estimate when the host holding it has usable
  timing evidence; an unplaced or unmeasured card has no estimate. Without them a studio renders
  everything at the fewest steps its card offers, because
  that is what the planner takes when a request names no adapter, and an
  explicit step count drops the adapter entirely. Each H3 card's engine
  facts ride alongside: its full step schedule, canvas multiple, trained and
  draft short edges, pixel budget, adapters with their steps, strengths and
  modes, the planner's own learned cost terms for each placed card, and every further engine setting the fleet publishes for the card:
  its sampler and schedule lists with their defaults, its trained video and
  audio shifts (and each adapter's own), reference sizing for reference
  cards, and, where the card carries a ControlNet, the guides it derives from
  a followed clip for each mode with the ControlNet's own strength range,
  default strength and start-to-end window. The page unfolds the Quality
  preset into an engine tier from them, so exact steps, the adapter and its
  strength, the canvas, the sampler, the schedule and both shifts can each be
  changed as a delta on the preset, with the cost moving as it is typed. A
  shot can follow a library clip, a picture, or one of the operator's own
  finished takes (added to the library through `take`); the Follows control
  appears only where the card derives a guide for the shot's mode, and its
  kind, strength and window start at the card's defaults. A finished take
  can have a region regenerated: the operator paints over any frame of it,
  the painted mask (white where painted, at the take's own size) and the
  take join the library, and the take's request comes back into compose
  around them, where the region reads on the slate and the graph with the
  same ControlNet strength and window. The lists are the engine's own; the
  studio adds no recommendation of its own.
- `video.refine@1.0.0` (durable operation): rewrites an operator's intent
  into the prompt structure MiniMax H3 was trained on. The child carries
  MiniMax's two published prompt-writing guides verbatim (`guides.py`, pinned
  by digest to the Hub revision they were taken from) and hands them, as the
  system instruction, to a text-generation card the fleet already holds ready
  through `POST /v1/chat/completions`: the configured `refine_model`, the
  request's, or the first ready text card (the fabric's own steward placement
  last). Attached library assets are labelled the way the guides expect
  (`Picture N` for keyframes and reference images, `Video N`, `Audio N`) and
  the mode picks the guide (the full-reference guide for `ref2va`, the base
  guide otherwise). The reply is cleaned (thinking blocks and fences
  stripped), bounded, and checked for the guide's sections; the result names
  the model, the guide and its digest, the labels, token counts, and any
  warnings. The whole prompt is kept in `refinements/<operation>.txt` and
  the result carries as much of it as fits the journal's result bound,
  flagged when cut. A `plan` returns a digest over the resolved model,
  guide, and labels; a `start` carrying that digest is refused if the
  fleet moved since review. Before anything is sent the child reads the
  chat placement's context window from the fleet and settles the rewrite's
  token budget: the room left after the guide and the intent, capped at the
  full allowance and never less than a rewrite needs; a window too small
  for the reference guides is refused with the numbers (the tokens needed,
  the window, the least that would do), and an engine failure after the
  request is reported in the engine's own words. Nothing leaves the fleet. The rewrite is an
  owned task in the child: a restart cannot resume it, and an interrupted
  row reports that rather than rerunning. Refinements have their own
  journal (`refinements.sqlite3`) bounded by `refine_timeout_seconds`.
- `video.assets@1.0.0` (read and write): the reference asset library. `list`
  returns the entries newest first (bounded, with a count and a truncation
  flag); `import` copies one media file from an absolute path on this host
  into the library under its SHA-256 (opened without following a link, this
  user's regular file, at most 128 MiB, first bytes sniffed as PNG, JPEG,
  WebP, GIF, HEIC, AVIF, MP4, WAV, MP3, FLAC, or Ogg; anything else is refused; the library
  holds at most 4000 assets and 64 GiB, imports past that are refused);
  `take` adds a finished take's clip to the library under the same rules,
  named by its operation id and located from the child's own journal, so
  one take can guide the next; `label` sets
  or clears an operator label kept in `labels.json` beside the entries;
  `remove` deletes one entry and its label.
- `video.takes@1.0.0` (read and write): housekeeping on finished takes, in the
  verb-discriminator shape `video.assets` uses. The render store keeps a
  bounded number of clips and prunes the oldest past it, so a take the
  operator values can be evicted while one they do not want lingers. `keep`
  protects a take's media from that pruning and `forget` releases it; `delete` removes
  its clip and its still now and records the take as gone. The marks also
  name the takes whose clips the pruning removed (`pruned`), so the page shows
  them as "clip removed" with Same seed instead of a blank still; the first
  pass at start names the clips an earlier release removed without a mark.
  At most 160 takes are kept at once: a further `keep` is refused rather than
  dropping an earlier one, so a kept clip is never pruned. The journal's
  record of what ran is never rewritten: what an operator owns here is the
  artifact. Every verb, `list` included, answers with the whole of both mark
  sets, so a page that has just loaded knows what an earlier session kept and
  deleted without asking again. The marks live in `takes.json` beside the
  renders, keyed by operation id and carrying the render job id, because the
  operator reads one and the pruner matches the other. A mark that cannot be
  written is refused rather than acknowledged, and the sets are bounded to
  what one reply can carry.

Settings (`StudioSettings`, the manifest's configuration schema): the Skulk
API base URL (default the local node), an optional default card, a render
timeout, how many finished clips to keep, an optional chat card for
refinement, a refine timeout, and an optional ComfyUI link for the `comfy`
surface. Preflight profile `local`.

Durable state lives under the child's working directory in `video-studio/`:
`operations.sqlite3` (renders), `refinements.sqlite3` and `refinements/`
(rewrites and their whole prompts), `logs/`, `renders/`, `assets/`
(reference files addressed by SHA-256, plus `labels.json`), and
`timings.json` (the newest 256 finished renders' timings, below).

### Render estimates

The studio carries no speed figures measured on some other machine. A host
that has never finished a render of a card gets no estimate for it, and the
page says so. Each collected take records its host (by installation id, so a
restart does not forget it), card, canvas, frame count, sampler, step count,
the engine's sampling clock and its wall clock; a take is recorded only when
exactly one host holds the card, so no render is credited to the wrong
machine. From those the studio learns, per host and card:

- a start cost once per render, inside the sampling clock (the engine staging
  its weights), separated from the per-evaluation cost when the host has
  rendered one canvas at two different evaluation counts;
- seconds per model evaluation at each canvas volume (width x height x
  frames) the host has rendered, read straight in log-log space between them;
- a tail outside the sampler (prompt encoding, decoding, muxing).

Only hardware-independent terms are built in: how many model evaluations each
sampler makes per step, read from the pinned ComfyUI (a second-order sampler
evaluates twice per step and once on its last), and how an evaluation's cost
scales beyond the canvases a host has rendered (by the volume to the 1.5
upward, from H3's attention-to-linear balance at its trained canvas, and
linearly downward). The readiness report carries each card's learned speed
and the pass counts beside its sampler list, so the page prices a shot with
the planner's own arithmetic as the operator edits it. Presets read what they
are (`Turbo 4`, `Turbo 8`, `Full 20`) rather than a verdict on quality.

`NOTICE` in this directory is the notice the MiniMax H3 Community License
requires beside the carried guides; the same text is `guides.NOTICE`.

## Web app

`web/` holds the Studio's UI: Vite, React, TypeScript, styled-components,
Storybook and Vitest, on Node 22. `npm run check` runs what CI runs;
`npm run storybook` serves the component library. The production build is
packed into the signed bundle by `tools/pack_web.py` before a release and
served by the child beside its API.

## Release

`capability-build` uses `--spec capability.toml` plus the manifest, signing
and release inputs to package the child from this source tree and sign the release; `capability-release install` and
`enable` verify the signature, the host facts (platform, Skulk version and
build digest, Python, dependency lock), and the artifact bytes, stage the
bundle under the owner root, and write the activation manifest the owner
discovers. The owner verifies that activation again before it launches the
child. The owner-harness integration exercises exactly that path: the
publisher command, the installer, the activation check, and the packaged
child under the owner against a loopback Skulk-shaped API.

## Surfaces

Two `link` surfaces are declared. `studio` is the Studio page: the child
serves the packed web app and a small JSON API (`server.py`, `webapp.py`) on
an ephemeral port under an unguessable path prefix and reports that URL with
every health reply, so the dashboard's flyout opens it in a new tab; the
platform carries the link as given (no proxying, no rewriting). Where it can
be opened from is the `page_reach` setting (`reach.py`). `fabric`, the
default, serves the host's tailnet when Skulk gives the child the host's
Tailscale address (`Startup.serve_host`). The page then listens on that
address and on 127.0.0.1 only, links the address, and refuses any caller
outside loopback and the tailnet, the local network included. If the address
cannot be bound yet, as when Tailscale starts after the child at boot, the
page serves and links loopback and keeps trying. On a host that gives no
serve address, `fabric` serves on every interface and names the host's
tailnet address, else its LAN address, as Skulk reports them in `/state`,
and the surface is not ready until Skulk has reported one. `loopback` serves
on 127.0.0.1 for a browser on the host only; a host name or IPv4 address
serves on every interface and names that. The page opens on the simple form,
the Compose tab's default workspace, and remembers the operator's choice
between the form and the node graph per browser. Either one is complete on its own: a shot is written,
started from a suggestion, refined and reviewed, planned, rendered and
cancelled without switching, and the other tabs stay in reach from both. The
page composes a request, refines it through the
guides with a word diff against the operator's text, plans it, starts and
cancels renders, plays finished clips (Range-served from the child's own
root), and manages the asset library (uploads stream straight into the
content-addressed store). "MiniMax H3" is displayed prominently and the
license notice is one click away. Every state-changing request must come
from the page's own origin; bodies are bounded; media names are strict and
entries are opened without following links. `comfy` is the render host's
ComfyUI page when the operator sets `comfy_url` in settings (the engine binds
loopback on the render host, so the link opens only from a browser there or
through the operator's own tunnel); unset leaves it not ready.

## Not in this release

The hosted MiniMax calls (dropped from the milestone; no key, no spend) and
an embedded (proxied) ComfyUI surface (a later milestone).
