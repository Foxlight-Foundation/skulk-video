# MiniMax H3 capability gap register

Everything MiniMax publishes for H3 that this capability does not implement,
everything it implements incorrectly, and everything a full-featured video
studio would have that this one does not.

## How to read this

**Historical inventory:** read [the current documentation index](README.md)
and implementation before using an entry as current status. The closure table
below is partial; absence from it does not prove a feature is still missing.
The SDK constraints recorded here describe the analysis-time pin. The current
protocol 4 SDK supports streaming; Studio continues to use unary operations.

This is an **inventory, not a plan**. Nothing here argues that a gap should or
should not be closed; the entries exist so the decision can be made with the
facts in hand. Each carries what is missing, why it matters, the evidence, and
one concrete way to close it — the suggestion is there to make the gap legible
and costable, not to recommend it.

Gap IDs are stable. New findings append; nothing is renumbered.

Two companion documents carry what does not belong in a register:
[`h3-sampling-primer.md`](h3-sampling-primer.md) explains what the scheduler,
sampler and shift knobs actually do and which are safe to expose (background
for G10, G11, G13, G80), and
[`h3-qualification-plan.md`](h3-qualification-plan.md) is the box-time plan
for the questions only hardware can answer (G10, G11, G12, G13, G19, and the
estimate constants behind G56), and
[`control-surface-design.md`](control-surface-design.md) recommends where each
knob in this register should surface, at which tier, and which should not
exist in the product at all.

Each entry names the repository the fix lands in. Roughly half are in Skulk
core — the card schema, the `/v1/videos` contract, the ComfyUI graph binding —
because the Studio cannot expose a control Skulk does not carry.

### Sources read

| Source | Revision / location |
|---|---|
| `MiniMax-AI/MiniMax-H3` GitHub repo (README, the nine bundled skills, `scripts/readme/`) | cloned at analysis time |
| `MiniMaxAI/MiniMax-H3` Hub repo (`docs/VIDEO_PROMPT_WRITING_GUIDE_{base,ref}_en.md`, `docs/QA-about-License.md`, README) | `main` |
| ComfyUI workflow templates `video_minimax_h3_t2v.json`, `video_minimax_h3_r2v.json` | `Comfy-Org/workflow_templates@main` |
| ComfyUI node sources `comfy_extras/nodes_minimax_h3.py`, `comfy_extras/nodes_video.py`, `comfy_extras/nodes_custom_sampler.py`, `nodes.py`, `comfy/samplers.py` | `comfyanonymous/ComfyUI@master` |
| SGLang cookbook `docs/cookbook/diffusion/MiniMax/MiniMax-H3.mdx` | `sgl-project/sglang@main` |
| `skulk-video-studio` (child + `web/`) | `claude/minimax-h3-analysis-745w1r` (from `2f03f5c`) |
| `Skulk` (video card schema, `/v1/videos`, ComfyUI runner) | `claude/minimax-h3-analysis-745w1r` (from `6fc27a1`) |
| `skulk-capability-nodes` (`sdk-public/skulk_capability_sdk`) | `claude/minimax-h3-analysis-745w1r` (from `3a7919b`) |

---

## Index

| ID | Gap | Area | Repo |
|---|---|---|---|
| G1 | No skill concept anywhere | Skills | studio + Skulk |
| G2 | No skill authoring surface | Skills | studio |
| G3 | No skill selection in compose | Skills | studio |
| G4 | No importer for upstream skills | Skills | studio |
| G5 | Hub-skill primitives have no local equivalent | Skills | studio |
| G6 | The refiner never sees the reference media | Prompt | studio |
| G7 | Three modes where the guides define five | Prompt | studio + Skulk |
| G8 | Refiner asks for an instruction form the guides do not define | Prompt | studio + Skulk |
| G9 | No prompt library, presets or shot templates | Prompt | studio |
| G10 | Scheduler pinned to `simple` against ComfyUI's own advice | Engine | Skulk |
| G11 | Sampler pinned to `res_multistep` | Engine | Skulk |
| G12 | `ref_image_size: max` unreachable | Engine | Skulk + studio |
| G13 | Sigma shifts not settable per request | Engine | Skulk + studio |
| G14 | No sub-maximum resolution / draft path | Engine | studio + Skulk |
| G15 | 21:9 advertised and unproducible; 3:4 missing from the picker | Engine | studio |
| G16 | Default canvas is 1:1, not 16:9 | Engine | studio |
| G17 | Default clip length is the card minimum | Engine | studio |
| G18 | No start offset for video references | Engine | Skulk + studio |
| G19 | ControlNet union patch downloaded and unwired | Assets | Skulk |
| G20 | Ten style embeddings shipped and undiscoverable | Assets | Skulk + studio |
| G21 | Adapters cannot declare a trigger phrase, description or alpha | Assets | Skulk |
| G22 | No adapter picker in compose | Assets | studio |
| G23 | No path to the wider adapter ecosystem | Assets | Skulk |
| G24 | Reference clip duration limits declared and never checked | Card truth | Skulk |
| G25 | Studio does not parse `reference_limits`; three different caps | Card truth | studio |
| G26 | Imported media has no duration; only images are probed | Card truth | studio |
| G27 | `video.aspect_ratios` parsed and unused | Card truth | studio |
| G28 | No 2K output and no statement of why | Output | studio + Skulk |
| G29 | No multi-shot assembly, stitching or scoring | Multi-shot | studio |
| G30 | A good take can be evicted; nothing can be protected | Output | studio |
| G31 | No authoring support for H3's dialogue markup | Dialogue | studio |
| G32 | No help for on-screen text | Dialogue | studio |
| G33 | License surface is correct but thin | Licensing | studio |
| G34 | Absent local safety guardrails are unmentioned | Licensing | studio |
| G35 | Graph mode is a fixed diagram, not an editor | Graph | studio |
| G36 | The canvas's own editing affordances are wired to nothing | Graph | studio |
| G37 | No graph document model to save, version or share | Graph | studio |
| G38 | The graph cannot branch or fan out | Graph | studio |
| G39 | The graph cannot represent the engine graph it drives | Graph | studio + Skulk |
| G40 | The Studio can see placement and cannot place | Lifecycle | studio |
| G41 | Cannot start or observe a model download | Lifecycle | studio |
| G42 | Cannot free VRAM or switch checkpoint partitions | Lifecycle | studio |
| G43 | Resident-partition visibility is capped and patched around | Lifecycle | studio |
| G44 | No `credential_inputs`; the credential store is unused | Platform | studio |
| G45 | Steward exposure covers two of six descriptors | Platform | studio |
| G46 | No Studio-authored descriptor annotations | Platform | studio |
| G47 | The `comfy` surface is a hand-configured link that rarely opens | Platform | studio |
| G48 | No guided first-run setup; FirstRun is a static teaser | Platform | studio |
| G49 | Durable state is files and one journal, not a model | Platform | studio |
| G50 | No localization | Web craft | studio |
| G51 | Dark-only, single palette, no theme tokens for a second | Web craft | studio |
| G52 | Effectively desktop-only | Web craft | studio |
| G53 | No comparison view for sweep takes | Web craft | studio |
| G54 | Thin keyboard and command surface | Web craft | studio |
| G55 | Accessibility attended but unaudited; no captions | Web craft | studio |
| G56 | Render estimates are two hard-coded constants that never learn | Observability | studio |
| G57 | No queue view | Observability | studio |
| G58 | No cost or GPU-time accounting | Observability | studio |
| G59 | No tracing hook | Observability | studio |
| G60 | No project or scene above a render | Multi-shot | studio |
| G61 | No continuity carry-over between shots | Multi-shot | studio |
| G62 | No audio post | Multi-shot | studio |
| G63 | No subtitles or captions | Multi-shot | studio |
| G64 | Five components are built, tested, storied and imported nowhere | Hygiene | studio |
| G65 | A refinement can be 12,000 characters; a render accepts 8,000 | Defect | studio |
| G66 | No draft persistence; a reload loses the prompt | Defect | studio |
| G67 | `MiniMaxH3AddGuide` accepts audio; we never anchor a soundtrack | Engine | Skulk |
| G68 | `MiniMaxH3AddGuide` accepts a clip; we only ever anchor a still | Engine | Skulk |
| G69 | Timed keyframes cannot anchor from the end of the clip | Engine | Skulk + studio |
| G70 | Reference conditioning strength and a clip's soundtrack are not controllable | Engine | Skulk |
| G71 | `UNETLoader.weight_dtype` pinned; the fp8 variants are unreachable | Runtime | Skulk |
| G72 | `CLIPLoader.device` pinned; the 15.7 GB text encoder cannot go to CPU | Runtime | Skulk |
| G73 | Container, codec and quality are fixed at mp4/h264/default crf | Runtime | Skulk |
| G74 | No 10-bit or HDR output | Runtime | Skulk |
| G75 | ComfyUI memory policy is not settable; the CUDA lane gets no flags | Runtime | Skulk |
| G76 | Refine `max_tokens` is below MiniMax's own example lengths | Prompt | studio |
| G77 | Refine temperature fixed; no top_p, no seed, so no reproducibility | Prompt | studio |
| G78 | The Settings screen cannot change any setting | Platform | studio |
| G79 | `ConcatenateVideo` exists in core ComfyUI and is unused | Runtime | Skulk |
| G80 | Advanced sigma-schedule nodes are unreachable | Runtime | Skulk |


## Closed since this register was written

The entries themselves are left as they were: they record what was true when
the register was read, and the IDs are referred to elsewhere. This table says
which of them had been recorded as closed at the time of these updates. Later
implementation is not exhaustively reflected here; an entry not listed needs
verification against current code before it is called open.

| Gap | Closed by | What changed |
|---|---|---|
| G22 | Studio PR #26 (U5.9) | Quality is one control, Draft / Standard / Best, each naming the adapter and step count that reaches it and, for the default card, what it costs on the host holding it. `video.readiness` carries the settings; the planner is unchanged. |
| G14 (half) | Studio PR #26 (U5.9) | The draft path is there: the turbo adapters are reachable by name rather than only as whatever the planner picks. The other half of G14 is untouched. `FramePicker` still sets only the aspect, so there is no way to ask for a sub-maximum canvas, and `RenderRequest.size` is still unreachable from the page. |
| G30 | Studio PR #27 (U5.8) | `video.takes` keeps a take from the render store's pruning, releases it, or deletes its clip and still. The marks are durable and carry the render job id, which is what pruning matches. |
| G65 | Studio PR #25 (U5.10) | The refined prompt is counted the way the child counts it, the remaining characters are shown where the text is written and reviewed, and Plan, Render and Refine all wait past the bound. |
| G66 | Studio PR #25 (U5.11) | The draft survives a reload: the prompt, the shot's settings and its references persist, deliberately without the reviewed plan. |
| G33 (partly) | Studio PR #22 (U5.2) | The header carries the product's full name beside the brand mark, and the MiniMax H3 name and licence link stay where the obligation needs them. |

The still backfill (U5.3, Studio PR #28) is not a register entry: the gap it
closes was found by driving U4 rather than by reading the sources, and its
cause was in Skulk core rather than here.

---

## Constraints that shape anything built from this list

These are platform facts, not gaps. They bound every suggestion below and are
worth reading first.

- **Eight descriptor slots per manifest.** `Manifest.descriptors` is
  `max_length=8` (`sdk-public/skulk_capability_sdk/contracts.py`). The Studio
  uses six (`plan`, `render`, `readiness`, `refine`, `assets`, `takes`;
  `takes` arrived with U5). **Two are left.** Skills, shots, upscale, image,
  speech and model-lifecycle each want one, so several must share a descriptor
  with a verb discriminator — the way `video.assets` and `video.takes` both do
  with an `op` field.
- **Four surface slots.** `Manifest.surfaces` is `max_length=4`; the Studio
  uses two (`studio`, `comfy`).
- **Unary only.** `Descriptor.io_mode` is `Literal["unary"]` and both chunk
  schemas are pinned to `None`. A capability child cannot stream, so live
  progress, preview frames and partial results must be polled through the
  durable-operation status path. Skulk's *extension* API has bidirectional
  provider streams; the capability-node SDK does not yet.
- **Proxied surfaces are declared but withheld.** `Surface.kind="proxied"`
  exists, and the SDK says its endpoints "are withheld from every projection
  until the proxy contract is qualified". Until then every surface is a link
  the browser must be able to reach on its own.
- **A call has at most 30 seconds.** `Bounds.call_seconds` is capped at 30;
  the Studio uses 20. Anything longer is a durable operation.
- **Sixteen credential inputs**, none currently declared (see G44).

---

# A. Skills

MiniMax ships nine skills with H3
([`skills/README.md`](https://github.com/MiniMax-AI/MiniMax-H3/blob/main/skills/README.md)):
one portable prompt-writing skill and eight style-specific production skills.
We have none, and no mechanism for one.

### G1 — No skill concept anywhere in the Studio
**Repo:** skulk-video-studio (primary), Skulk (steward exposure)

**What's missing.** `grep -ri skill` over `src/`, `web/src/` and `schemas/`
returns nothing. There is no place to store a skill, no way for an operator to
write one, no way to select one for a render, and no way to import the nine
MiniMax publishes.

**Why it matters.** A skill is the unit MiniMax uses to carry everything that
is not in the model: the production order, the questions to ask before
spending GPU minutes, the shot-table format, the QC checklist, the fallback
policy. `h3-prompt-writing` is explicitly portable — "a plain Markdown +
reference-file skill with no external API calls, so it works in Claude Code,
the Claude Agent SDK, Cursor, Windsurf, OpenAI-based agents/Codex, LangChain,
or any other harness that can read a `SKILL.md` and local files" (repo
README). Our `video.refine` *is* that skill, hard-coded: one system prompt,
two guides, no way to add a third thing.

**Evidence.** `refine.py:153` `build_messages` builds one fixed system
instruction from `guides.py`; `guides.py:29` `GuideName = Literal["base",
"reference"]` is the entire vocabulary.

**Suggested implementation.** Skill verbs behind a discriminator, modelled on
`video.assets` and, by the descriptor decision (Open question 2), sharing a
descriptor rather than taking one of the two remaining slots; `video.assets`
is the natural host, a skill being a content-addressed bundle of files the
way an asset is:

- Storage: `video-studio/skills/<slug>/` holding `SKILL.md` and
  `references/*`, content-addressed the way assets are, with a
  `skills.json` index (`slug`, `name`, `description`, `version`, `source`,
  per-file `sha256`, `installed_at`, `enabled`).
- Verbs: `list`, `install` (absolute host path or uploaded archive, same
  bounded-read discipline as `assets.import`: `O_NOFOLLOW`, regular file,
  size cap, count cap), `show`, `enable`, `disable`, `remove`.
- Parse YAML frontmatter into a typed `SkillRecord` (`name`,
  `description`, `compatibility`, optional `allowed-tools`,
  `trigger-words`, and — see G5 — a Foxlight `requires` list) and refuse a
  skill whose frontmatter does not parse rather than half-loading it.
- Ship the two MiniMax guides as a **built-in, non-removable skill**
  (`h3-prompt-writing`) so today's behaviour becomes "the default skill"
  and the whole refine path becomes skill-driven.
- Bound it: ~64 skills, 256 KiB per `SKILL.md`, 1 MiB per reference file,
  so a listing still fits one wire frame.

### G2 — No skill authoring or editing surface
**Repo:** skulk-video-studio (`web/`)

**What's missing.** Even with G1's storage, an operator has no way to write
one. The MiniMax skills are living documents ("The skills are actively
maintained and still evolving") and the repo invites forks: "If you optimize
an existing skill or add a new one, open a PR".

**Suggested implementation.** A `Skills` screen (a seventh `View`, sibling of
`Library`): list, a Markdown editor with live frontmatter validation, a
reference-file manager reusing `DropTarget`/`AssetTile`, a dry-run that shows
the assembled system instruction for a given mode, and "duplicate to edit" so
a built-in skill can be forked without being mutated. Story and test per
component, per `AGENTS.md`.

### G3 — No skill selection in the compose flow
**Repo:** skulk-video-studio

**What's missing.** `RefineRequest` (`contracts.py`) has `prompt`, `mode`,
`seconds`, `model`, `references`, `plan_digest`. No `skill` field, so a
rewrite cannot be steered by anything but the mode.

**Suggested implementation.** Add `skill: str | None` to `RefineRequest`
(slug; `None` = the built-in). Resolve it in `refine.py` alongside
`guide_for(mode)`, and extend `RefineResult` with `skill` and `skill_sha256`
beside the existing `guide`/`guide_sha256`, so the digest-pinning that
already protects the guides covers skills. The plan digest must bind the
resolved skill exactly as it binds the resolved model and labels. In `web/`,
a skill chip on `ComposeBar` beside the mode control.

### G4 — No importer for the upstream skill repository
**Repo:** skulk-video-studio (`tools/`)

**What's missing.** MiniMax distributes skills through
`npx skills add https://github.com/MiniMax-AI/MiniMax-H3 --skill <name>` and
pins them with `skills-lock.json` (`{source, sourceType, skillPath,
computedHash}`). We have no equivalent, and must not shell out to `npx` from a
signed capability child.

**Suggested implementation.** `tools/import_skills.py`, run at release time,
not runtime: fetch a pinned commit of the upstream repo, copy
`skills/<name>/` into `src/foxlight_video_studio/skills/`, write a lock file
in upstream's shape plus the commit. A CI test then asserts the bundled
copies still match their recorded hashes — the guard `guides.py` already has
for the two guides. Operator-supplied skills install from a local path only;
no network fetch from inside the child.

### G5 — The Hub skills' primitives have no local equivalent
**Repo:** skulk-video-studio

**What's missing.** Eight of the nine upstream skills declare a
`compatibility` that begins "Requires the MiniMax Hub agent" and ends "not
portable to generic agent harnesses"; the parenthetical between varies by
skill (`3d-animation-short-generator`: "canvas workspace, choice cards, and
hub_generate_image/hub_generate_video tools").
`brand-promo-video-generator` lists thirteen `allowed-tools`: `webfetch`,
`hub_image_search`, `hub_analyse_media`, `hub_canvas_get_node`,
`hub_canvas_group_recent_outputs`, `hub_generate_image`, `hub_generate_video`,
`hub_generate_audio`, `hub_generate_music`, `hub_synthesize_speech`,
`hub_video_edit`, `hub_audio_meta`, `task`.

| Hub primitive | Skulk equivalent | Status |
|---|---|---|
| `hub_generate_video` | `POST /v1/videos` | present, wired |
| `hub_generate_image` | `POST /v1/images/generations`, `/v1/images/edits` | present in Skulk, **not wired into the Studio** |
| `hub_generate_audio` (voiceover), `hub_synthesize_speech` | `POST /v1/audio/speech` (`tts@1.0.0`) | present in Skulk, **not wired** |
| `hub_video_edit` | — | **absent from Skulk** |
| `hub_generate_music` | — | **absent from Skulk** |
| `hub_analyse_media` | a vision chat card via `/v1/chat/completions` | possible, **not wired** (G6) |
| `hub_image_search`, `webfetch` | — | absent; both reach outside the fleet |
| canvas nodes, choice cards | `Graph` is a fixed five-node display | **absent** (G35–G39) |

**Why it matters.** A confirmation-image step is the spine of
`co-op-game-intro-generator` and `minimalist-product-ad-generator`: generate a
still, get approval, then use the approved still to drive the video. Without
an image leg, those workflows cannot be expressed at all.

**Suggested implementation.** Add a declared-capability list to the skill
record (`requires: [video, image, chat, tts, music]`) and refuse to enable a
skill the fleet cannot serve, with the reason — the shape `video.readiness`
already uses. Add the image and TTS legs to `skulk_api.py` (it already speaks
`/v1/chat/completions`; these are small additions). Then either port the
Hub-only skills natively or keep them in the catalogue marked unavailable,
rather than letting them fail mid-workflow.

---

# B. Prompt intelligence (H3-Context-IR parity)

MiniMax is emphatic that this stage is not optional: "H3-Context-IR is
critical to the quality of the final output, so we strongly recommend
incorporating it into your generation pipeline or following the 'Prompting
Guidance' to build your own context-processing system." (README, System
Overview.) `video.refine` is our version and is a genuinely good start — the
guides are carried byte-identically (verified: both embedded constants
hash-match `skills/h3-prompt-writing/references/{base,ref}-en.txt`).

### G6 — The refiner never sees the reference media
**Repo:** skulk-video-studio

**What's missing.** `build_messages` (`refine.py:153`) sends the chat model a
*description* of each attachment — `- <Picture 1>: the first frame of the
target video (0.00 seconds).` — and never the bytes. The model is asked to
write `subject_definitions` and `retention_analysis` about images, clips and
audio it has not perceived.

**Why it matters.** Upstream's Context-IR output for the Ref2VA case reads
`<Subject 1> is the young man with short wavy blonde hair, wearing a bright
pink suit jacket, matching pink trousers, an unbuttoned white shirt, and
silver rings, holding a small black lamb in his arms in <Video 1>` — every
word of that comes from watching the clip. The token counts say the same: that
call consumed **33,323 prompt tokens** (README, case-Ref2VA). A text-only
refiner can only invent those sections.

**Suggested implementation.** Send the images. Skulk's chat path already
carries vision (`VISION_MEDIA` plane; MLX `mlx-vlm`, `llama_server`
`--mmproj`, vLLM). In `refine.py`, build OpenAI-style multimodal content parts
for image references, select the refine card by a vision-capability check
rather than by name or first-ready order (`choose_chat_model`, `refine.py:271`:
the request's model, else the configured refine card, else the first ready
text card with steward placements last),
and fall back to today's label-only behaviour with an explicit `warnings`
entry when no vision card is placed, so the result says which it got. For
video references, sample a first/middle/last triple as labelled stills. For
audio, transcribe through the fleet's `stt@1.0.0` and pass the transcript plus
a timbre note, or state in the fact list that the audio was not analysed.

### G7 — Three modes where the guides define five
**Repo:** skulk-video-studio, Skulk

**What's missing.** `VideoMode = Literal["t2va", "fl2va", "ref2va"]`
(`contracts.py:43`; Skulk's enum matches). The base guide defines **four**
(T2VA, I2VA, FL2VA, L2VA, in its title), the reference guide adds Ref2VA,
and the `h3-prompt-writing` skill presents the **five** together — each with
its own mandatory first line:

- I2VA: `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.`
- FL2VA: `How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark…; Picture 2 (from Shot N) aligns with the S.SS-second mark…`
- L2VA: the same form with a single picture at the S.SS mark.

`refine.py:220-224` already nudges the model toward the right one, but the
mode is not a first-class value: the UI shows "frames" for all three,
`RefineResult.mode` cannot record which was used, and no plan or skill can
branch on it.

**Suggested implementation.** Keep the wire modes (the checkpoint partition
really is FL2VA vs Ref2VA) and add a derived **prompt form** —
`t2va | i2va | fl2va | l2va | ref2va` — computed from the attached roles,
carried on `RenderPlan` and `RefineResult`, shown in the UI, used to select
the instruction line. Pure addition; nothing submitted changes.

### G8 — The refiner asks for an instruction form the guides do not define
**Repo:** skulk-video-studio, Skulk

**What's missing.** Whenever an fl2va request carries a timed keyframe
(`if timed:`, `refine.py:196-197`; first plus last alone takes the FL2VA
form), `refine.py:214-217` instructs the model to "Use the multi-keyframe
alignment instruction naming every picture with its time". No such instruction exists in either guide — §2.1 of
`base-en.txt` defines exactly three forms. Upstream's own server is narrower:
"For `fl2va`, provide one or two image conditions with role `keyframe`. The
supported frame-index sets are `[0]`, `[-1]`, and `[0, -1]`." (SGLang §4.)

We allow eight (`MAX_KEYFRAMES = 8`, `contracts.py:45`;
`MAX_VIDEO_KEYFRAMES = 8`, `Skulk/src/skulk/shared/types/video.py:46`),
implemented by chaining `MiniMaxH3AddGuide` (`graph.py:_add_timed_guides`).

**This is not necessarily wrong** — `MiniMaxH3AddGuide` is a real ComfyUI node
and chaining it is a legitimate extension. But it is ours, not MiniMax's, and
the refiner presents it to the chat model as if it were in the guide.

**Suggested implementation.** Two separable changes. (a) Stop claiming guide
conformance: emit the guide form the attached roles fit — I2VA for a first
frame alone, FL2VA for a first frame plus one later picture at any S.SS mark
(a last frame or a timed keyframe), L2VA for a lone later picture — and past
two pictures keep the two-picture form for the first two and describe the
remaining timed anchors in prose inside `integrated_multimodal_description`
(which the guide does support — "the exact point where referenced content
appears"), plus a `RefineResult` warning that the shape is a Skulk extension. (b) Qualify 3+ keyframes against 1 and 2 and
record the result; if it degrades, gate the cap per card rather than leaving
an untested affordance in the UI.

### G9 — No prompt library, presets, or reusable shot templates
**Repo:** skulk-video-studio

**What's missing.** Every render starts from an empty `PromptSurface`.
`composer` holds one draft; nothing is saved. Upstream's skills revolve around
reusable structure — `co-op-game-intro-generator` ships
`references/h3-video-prompt-template.md` and
`references/h3-confirmation-image-template.md` as "mandatory runtime inputs,
not optional background notes".

**Suggested implementation.** Fold into the skill store (G1): a skill may
carry `references/*.md` templates and compose offers "start from a template"
for the selected skill. Separately keep the last N submitted requests as named
presets — the data already exists (`Status.input` is the full
`RenderRequest`, which `sweeps.ts:sweepBase` already round-trips).

### G76 — The refiner's token cap is below MiniMax's own example lengths
**Repo:** skulk-video-studio

**What's missing.** `MAX_OUTPUT_TOKENS: Final = 2048` (`refine.py:54`) is sent
as `max_tokens` on every chat completion (`refine.py:411`), with the comment
"Room for the longest full-reference rewrite the guide describes."

**Why it matters.** It is not. MiniMax publishes the completion sizes its own
Context-IR produced for the three README cases:

| Case | `completion_tokens` |
|---|---|
| T2VA (10 s) | 2,915 |
| I2VA (8 s) | 10,022 |
| Ref2VA (5 s) | 5,976 |

All three exceed 2,048, and the largest is nearly five times it. The longest
is a *base*-mode rewrite, so this is not a Ref2VA-only concern.

**What happens when it is hit is correct, and better than it looks.**
`ChatRefineAdapter._run` rejects any reply whose `finish_reason` is not
`None` or `"stop"` before `parse_reply` ever sees it (`refine.py:415-418`),
raising `ReplyUnusable("the chat model stopped before finishing the
rewrite")`. So a capped rewrite fails cleanly rather than arriving truncated
and being misreported as a badly shaped one. Explicit truncation detection is
already implemented and does not need building.

The gap is therefore narrower than a defect and still real: **a rewrite of the
length MiniMax's own examples reach cannot be produced at all.** It fails, and
the failure names the model rather than the ceiling, so an operator has no way
to know the limit is ours and adjustable.

**Suggested implementation.** Raise the cap to cover the observed range
(12,000 output tokens is the same order as `MAX_REFINED_CHARS`) and make it a
setting, so a small local card can be given a smaller one. Extend the existing
refusal message to name the cap when `finish_reason == "length"` specifically,
distinguishing "we cut this off at 2,048 tokens" from a filter stop. This
interacts with G65 — the render ceiling is 8,000 characters — so the two
bounds should be reasoned about together.

### G77 — Refinements are neither tunable nor reproducible
**Repo:** skulk-video-studio

`TEMPERATURE: Final = 0.4` (`refine.py:56`) is fixed, and the chat request
(`skulk_api.py:453`) sends only `model`, `messages`, `stream`, `max_tokens`
and `temperature` — no `top_p`, no `seed`. So the one creative dial in the
prompt pipeline is a constant, and the same intent refined twice can produce
two different prompts with no way to reproduce either. Renders are carefully
seed-pinned and digest-bound; the rewrite that decides what is rendered is
not.

**Suggested implementation.** Expose temperature (and optionally top_p) on
`RefineRequest` with the current value as the default, send a `seed`, and
record all three on `RefineResult` so a refinement can be repeated exactly —
the same discipline `RenderPlan.seed` already applies to renders.

---

# C. Engine controls H3 and ComfyUI expose that we do not

Everything here is a value hard-coded in
`Skulk/src/skulk/worker/runner/comfy/graph.py` or absent from
`VideoGenerationTaskParams`.

### G10 — Scheduler pinned to `simple`, against ComfyUI's own advice
**Repo:** Skulk

See [`h3-sampling-primer.md`](h3-sampling-primer.md) for what each of the nine does, and Block 1 of [`h3-qualification-plan.md`](h3-qualification-plan.md) for the run that settles it.

**What's missing.** `SCHEDULER_NAME: Final = "simple"` (`graph.py:41`), used
in `BasicScheduler` with no override. `comfy.samplers.SCHEDULER_NAMES` offers
nine: `simple`, `sgm_uniform`, `karras`, `exponential`, `ddim_uniform`, `beta`,
`normal`, `linear_quadratic`, `kl_optimal`.

**Why it matters.** The official R2V template's own note: "Sampler:
`res_multistep`. **`beta` or `normal` scheduler tends to outperform `simple`
for reference-heavy prompts like this one**". Every Ref2VA render we produce
uses the scheduler ComfyUI recommends against for Ref2VA.

**Suggested implementation.** Add `scheduler` to `VideoCardConfig` as a
default plus an allowed set, default per mode (`beta` for `ref2va`, `simple`
otherwise), add an optional `scheduler` to `VideoGenerationTaskParams` /
`VideoCreateRequest` validated against that set, project it in
`VideoCapabilitySection`, surface it in the plan and an advanced compose
editor.

### G11 — Sampler pinned to `res_multistep`
**Repo:** Skulk

See the primer for the sampler families, evaluations per step and which entries should never be exposed (`dpm_fast`, `dpm_adaptive`, the `cfg_pp` variants and `cfgpp_ud10_ab`); Block 3 of the qualification plan ranks them.

**What's missing.** `SAMPLER_NAME: Final = "res_multistep"` (`graph.py:40`) in
`KSamplerSelect`, which accepts any of `comfy.samplers.SAMPLER_NAMES` — 45
entries (42 in `KSAMPLER_NAMES` plus `ddim`, `uni_pc` and `uni_pc_bh2`),
including the `res_multistep_ancestral` and `seeds_2`/`sa_solver`
families. This is the documented default and belongs as the default,
but there is no way to A/B another sampler when qualifying an adapter, and
community checkpoints can prescribe their own ("a remixed checkpoint that
prescribes a custom sampler is only covered when that sampler contract can be
reproduced", SGLang §3).

**Suggested implementation.** Same shape as G10, plus
`VideoCompanionConfig.sampler` so an adapter can pin its own.

### G12 — `ref_image_size` pinned to `match`; `max` unreachable
**Repo:** Skulk, skulk-video-studio

Block 7 of the qualification plan measures what `max` costs and buys.

**What's missing.** `graph.py:597` sets `"ref_image_size": "match"` on
`MiniMaxH3ReferenceToVideo` unconditionally.

**Why it matters.** The template note: "`match` scales references down to the
generation's resolution (faster); **`max` keeps up to a 2048px short edge for
stronger identity fidelity**, at the cost of speed since reference tokens ride
along every sampling step." Identity fidelity is the point of Ref2VA; a user
whose face reference drifts has no lever.

**Suggested implementation.** `reference_fidelity: Literal["match","max"]` on
the request (default `match`), through `VideoGenerationTaskParams`, bound at
`graph.py:597`, reported on `RenderPlan` so the cost is visible before
approval, and a two-state control in the Ref2VA compose path. It changes
render time materially, so it must sit inside the plan digest.

### G13 — Sigma shifts cannot be set per request
**Repo:** Skulk, skulk-video-studio

The two shifts are coupled — `audio_scale = video_shift / audio_shift` — which the primer explains and Block 4 of the qualification plan measures.

**What's missing.** `video_shift` / `audio_shift` exist on the card and on
each companion (`VideoCompanionConfig:1096-1099`) and are bound to
`MiniMaxH3SigmaShift`, but there is no request-level override.

**Why it matters.** Upstream treats them as ordinary request parameters:
`"flow_shift": 12.0, "audio_flow_shift": 3.0` appear in every SGLang example
body, and §10 states "`flow_shift` controls video diffusion and
`audio_flow_shift` controls audio diffusion." They are the main
motion/coherence dial for this architecture, and adapters ship different
values — the 4-step 768p turbo LoRA wants `video_shift = 6.0` where the 8-step
wants `12.0`. An operator qualifying a community adapter cannot try its
published shift without publishing a new signed card.

**Suggested implementation.** Optional `video_shift` / `audio_shift` on
`VideoCreateRequest` and `VideoGenerationTaskParams`, bounded, resolved with
the existing precedence (request → companion → card) in `plan_comfy_render`,
reported on `RenderPlan`, digest-bound, exposed under an advanced disclosure.

### G14 — No sub-maximum resolution / draft-quality path
**Repo:** skulk-video-studio (UI), Skulk (planner)

**What's missing.** `choose_canvas` (`planning.py:180`) always resolves to
`default_short_edge` (768) then trims to `max_pixels`. `size` exists on
`RenderRequest` but **the compose UI has no control for it** — `FramePicker`
offers ratios only.

**Why it matters.** Both official templates drive the canvas from a
`ResolutionSelector` with a **megapixel** input defaulting to `0.4` MP, and
ship a table from 0.2 MP (608×352) to 0.98 MP (1344×768, "official 768p").
That is the iterate-cheap-then-finalise workflow. At the measured `comfy-rocm`
figure in `planning.py:30` (150 s/step at 768×768), a 0.2 MP draft is roughly
a quarter of the cost. Every exploratory render currently pays full price.

**Suggested implementation.** A megapixel control in the frame editor writing
`size` (snapped to `canvas_multiple`, honouring the ratio), using the
template's table as presets, showing the resolved pixels and revised
`estimated_seconds` in the plan.

### G15 — 21:9 is advertised and unproducible; 3:4 is missing from the picker
**Repo:** skulk-video-studio

**What's missing.** Both cards declare
`aspect_ratios = ["21:9","16:9","4:3","1:1","3:4","9:16"]`.
`FramePicker.types.ts` offers `'16:9' | '9:16' | '1:1' | '4:3'`.

21:9 cannot be produced at all. With `default_short_edge = 768` and
`max_pixels = 1032192`, 21:9 resolves to 1792×768 = 1,376,256 px, exceeds the
budget, and the budget-fit branch (`planning.py:200-215`) collapses it to
**1344×768 — which is 16:9**. The plan warns and renders the wrong shape,
pointing at a `size` escape hatch the UI does not offer (G14). A true 21:9
inside the budget is 1344×576.

**Suggested implementation.** (a) When a requested ratio does not fit at the
trained short edge, **reduce the short edge to honour the ratio** instead of
distorting it; keep the warning but make it say the short edge was reduced.
(b) Drive `FramePicker` from `video.aspect_ratios` (already parsed at
`skulk_api.py:96`, unused) rather than a hard-coded literal union.

### G16 — Default canvas is 1:1, not 16:9
**Repo:** skulk-video-studio

**What's missing.** `composer.ts` defaults `aspect: null`; with no aspect and
no keyframe, `choose_canvas` falls back to `request.aspect_ratio or "1:1"`
(`planning.py:192`) → 768×768.

**Why it matters.** Nothing upstream defaults to square. Both ComfyUI
templates default to `16:9 (Widescreen)`; the card lists `21:9` and `16:9`
first; every reproducible script uses 16:9 or `auto`; SGLang §10 notes that
for Ref2VA `auto` "resolves to the model's 16:9 fallback". A new user's first
text-to-video render comes out square for no stated reason.

**Suggested implementation.** Default to the card's first listed ratio that
fits the pixel budget, reading `video.aspect_ratios` instead of the `"1:1"`
literal, and set `composer` defaults to match so UI and planner agree before
the first plan.

### G17 — Default clip length is the card minimum
**Repo:** skulk-video-studio

`plan_render` uses `video.min_seconds` (4 s) when `seconds` is blank.
Upstream's verified profile and both templates default to 5 s; the reproducible
cases run 5, 8 and 10 s. Add `default_seconds` to `VideoCardConfig` (5 for both
H3 cards) and use it.

### G18 — No start offset for video references
**Repo:** Skulk, skulk-video-studio

**What's missing.** SGLang §10: "`conditions[].start_time_seconds` selects a
non-negative offset for a video reference. Its visual and audio streams are
always sought together." `VideoReferenceSpec` has `at_seconds` for keyframes
only; there is no offset for a `reference`-role clip.

**Why it matters.** Reference clips must be 2–15 s. Any longer source has to
be trimmed outside the Studio, and the trim point is exactly the creative
decision.

**Suggested implementation.** `start_seconds: float | None` on
`VideoReferenceSpec` and the Studio's `Reference`, valid for `video` and
`audio` kinds. In `graph.py`, bind it through the `LoadVideo` /
`GetVideoComponents` chain. Pair with G26 so the UI can show a range slider on
an imported clip.

### G67 — `MiniMaxH3AddGuide` accepts audio and we never anchor a soundtrack
**Repo:** Skulk

**What's missing.** The node takes an optional `audio` input alongside
`image`: "Soundtrack to anchor starting at the same frame index, cropped to
the video's remaining duration." (`nodes_minimax_h3.py:181`.) It also takes an
`audio_vae` for exactly that purpose. `graph.py:_add_timed_guides` passes
`positive`, `vae`, `latent`, `image` and `frame_idx` and nothing else.

**Why it matters.** Anchoring a soundtrack at a frame is how you place a
specific sound, line or sting at a specific moment — the audio counterpart of
a keyframe, on a model whose whole selling point is joint audio-video
generation. It is also the only mechanism for partial score control that does
not go through Ref2VA.

**Suggested implementation.** Allow an `audio` asset to carry the `keyframe`
role with `at_seconds` (today `_validate_role_kind` in
`Skulk/src/skulk/shared/types/video.py` requires an image for every keyframe
role), wire it and `audio_vae` into the guide node, and represent it in the
Studio as a timed marker on the same timeline the image keyframes use.

### G68 — `MiniMaxH3AddGuide` accepts a clip and we only ever anchor a still
**Repo:** Skulk

**What's missing.** The node's `image` input tooltip: "Image or video frames to
anchor. **Multi-frame batches are anchored as a clip** and cropped down to the
model's valid clip lengths: 5, 22, 39... (17k + 5) frames. Batches shorter
than 5 frames use only the first image." `graph.py` always feeds it a single
`LoadImage`.

**Why it matters.** Anchoring a clip rather than a frame is video continuation
and extension: hand it the last 22 frames of the previous take and the model
continues from real motion rather than from one still. On a model capped at 15
seconds, continuation is how you get past the cap, and it is strictly better
than last-frame chaining (G61) because it carries motion, not just pose.

**Suggested implementation.** Let a `keyframe`-role reference be a video
asset, decode it through `LoadVideo` + `GetVideoComponents` and feed the frame
batch to the guide node. The clip-length snapping is the model's own, so the
Studio only needs to show which valid length a chosen span will round to.

### G69 — Timed keyframes cannot anchor from the end of the clip
**Repo:** Skulk, skulk-video-studio

`MiniMaxH3AddGuide.frame_idx` is `min=-9999, max=9999` with "Negative values
are counted from the end of the video". `graph.py` uses `-1` for a
`last_frame` in ref2va, but `keyframe_index()` clamps every timed anchor to
`min(frame_count - 1, max(0, round(at_seconds * fps)))`, so "two seconds
before the end" is inexpressible — the caller has to know the final frame
count, which the frame grid decides after rounding.

**Suggested implementation.** Allow a negative `at_seconds` on a keyframe
reference meaning "from the end", and pass it through as a negative
`frame_idx`.

### G70 — Reference conditioning strength and a clip's soundtrack are not controllable
**Repo:** Skulk

Two knobs in one node. First, `MiniMaxH3ReferenceToVideo.vae` and `audio_vae`
are **optional**: "Without it reference images/videos only condition the text
encoder." That is a genuine strength dial — text-encoder-only conditioning is
cheaper and weaker — and `graph.py` always wires the video VAE, so it is
unreachable. Second, a reference video's soundtrack is wired automatically:
`graph.py` sends `GetVideoComponents` output 0 to `ref_videos.ref_video_N` and
output 1 to `ref_video_audios.ref_video_audio_N` every time. There is no way
to use a clip for motion while suppressing its audio, and no way to pair a
reference video with a *different* soundtrack, both of which the node's
separate inputs allow.

---

# D. Model assets we download and cannot use

### G19 — The ControlNet union model patch is dead weight
**Repo:** Skulk

Blocks 5 and 6 of the qualification plan split this into the structural-control question and the masked-regeneration question, which have different preconditions.

**What's missing.** Both cards pin
`model_patches/minimax_h3_fun_controlnet_union_pruned_int8_convrot.safetensors`,
**2,296,635,360 bytes**. `graph.py:companion_file` knows how to name a
`ModelPatch` and `MODEL_FOLDERS` exposes `model_patches/` to ComfyUI — but
`select_adapter` (`graph.py:229`) returns `None` when no `lora` is named and
raises `ValueError("... is a model_patch, not a lora")` when the named
companion is not one (`graph.py:238`, `:244-247`), and `build_prompt` only
ever wires `LoraLoaderModelOnly`. No
graph node consumes a model patch.

**What the patch actually buys.** ComfyUI ships the consuming node:
`MiniMaxH3FunControlNetApply` (`comfy_extras/nodes_minimax_h3.py:573`). Its
inputs are `model`, `model_patch`, `vae`, `strength` (0–10, default 1.0),
`start_percent` and `end_percent` (0–1, advanced), plus three optional media
inputs — and those three give it **three distinct modes**, not one:

| Inputs | What it does |
|---|---|
| `control_video` | Structural conditioning: the control video is VAE-encoded as a hint and fed alongside the latent. Pose, depth, canny, and whatever else the union was trained on. |
| `mask` (+ optional `source_video`) | **Masked video regeneration.** The tooltip is explicit: "1 marks the regions to regenerate." `MiniMaxH3FunControlPatch.prepare_control_latent` builds `visibility = 1 - mask`, encodes `source * visibility`, and concatenates the hint with the visibility and masked latents. Without `source_video` the source is zeros, so the masked region is generated from nothing. |
| both | Structural control confined to a masked region. |

So the unused 2.3 GB is not only "ControlNet". It is also **video inpainting
and region-preserving editing**, which is a different feature class and one
with no other route in the product — H3's own Ref2VA path conditions globally
and cannot be told "keep everything but this".

**Why it matters.** Two costs. Every operator pays 2.3 GB of download and disk
for a file that cannot run. And structural conditioning plus masked
regeneration — the standard way to get repeatable camera and subject motion
across a shot series, and the only way to fix one region of a take without
re-rolling it — is unavailable.

**Suggested implementation.** Either wire it or drop it, and say which.
Wiring: load with `ModelPatchLoader`, apply `MiniMaxH3FunControlNetApply` onto
the model reference in `build_prompt` between the LoRA and the sigma shift,
add `control` and `mask` reference roles plus `control_strength`,
`control_start_percent` and `control_end_percent` to the request, and let a
`source_video` default to a previous render so "regenerate this region of that
take" is expressible. It needs its own qualification run, and the mask path
needs a mask-authoring surface in the Studio (which the asset library and the
graph both bear on). Dropping: remove the companion from both cards and
reclaim 2.3 GB per install. The current state is the worst of both.

### G20 — Ten style embeddings are shipped, undiscoverable, and unvalidated
**Repo:** Skulk (projection), skulk-video-studio (UI)

**What's missing.** Both cards pin ten embeddings —
`minimaxh3_art_is_explosion`, `minimaxh3_blooming_flowers`,
`minimaxh3_bullet_time`, `minimaxh3_dark_magic`, `minimaxh3_fire_breath`,
`minimaxh3_four_seasons`, `minimaxh3_kiss_camera`, `minimaxh3_spiral_ascent`,
`minimaxh3_storm_magic`, `minimaxh3_truman_show`. `VideoCapabilitySection.from_model_card`
(`Skulk/src/skulk/api/types/api.py:765`) filters companions to
`kind == VideoCompanionKind.Lora`, so `/v1/models` never mentions them and the
Studio cannot know they exist.

**Why it matters.** They are *usable today* — ComfyUI resolves them from
prompt text with the `embedding:` prefix (ComfyUI PR #15697; both templates
document it: "reference one in the prompt text with the `embedding:` prefix
and the filename without its extension, for example
`embedding:minimaxh3_art_is_explosion`"), and `extra_model_paths_yaml` already
exposes the staged `embeddings/` folder. The plumbing works; discovery is
missing. Ten named visual effects only reachable by someone who read the
ComfyUI template.

**Suggested implementation.** Project non-LoRA companions in
`VideoCapabilitySection` (an `embeddings` list beside `adapters`); parse them
in the Studio's `VideoContract`; offer an effects chip row in compose that
inserts `embedding:<name>` at the cursor; and have `plan_render` refuse a
prompt naming an `embedding:` the card does not pin, instead of letting
ComfyUI fail mid-render. Confirm end to end on a real render first — this
rests on the template note plus the staged folder, not an observed run.

### G21 — Adapters cannot declare a trigger phrase, description or alpha
**Repo:** Skulk

**What's missing.** `VideoCompanionConfig` (`model_cards.py:1074`) carries
`kind, name, path, repo, revision, size_bytes, modes, steps, strength,
video_shift, audio_shift`. No human-readable description, no trigger phrase,
no alpha.

**Why it matters.** Style LoRAs in this ecosystem require prompt tokens. The
SGLang recipe table has a "Prompt requirement" column, and
`fal/MiniMax-H3-Realism-People-LoRA` requires the literal token `r34l1sm`.
Select that adapter and the render silently comes back without the style. §3
says the same generally: "preserve any trigger phrase, scale, and alpha
metadata." Alpha matters for LightX2V-style checkpoints that omit training
alpha from their metadata — SGLang requires `--lora-alpha 8` to reproduce the
author's reference implementation.

**Suggested implementation.** Add `trigger_phrase`, `description` and `alpha`
to `VideoCompanionConfig`; project them in `VideoAdapterSection`; show the
trigger in the adapter picker; warn in `plan_render` when the selected
adapter's trigger is absent from the prompt.

### G22 — No adapter picker in the compose UI
**Repo:** skulk-video-studio

**What's missing.** `composer` state has `lora` and `loraStrength` with
setters, `request()` sends them, `choose_adapter` resolves them — but
`Compose.tsx:228-236` renders exactly seven editors: mode, length, frame,
steps, seed, audio, takes. Nothing sets `lora`.

**Why it matters.** The planner therefore always picks the fewest-step adapter
(`planning.py:106`): **every UI render is a 4-step turbo render**, and
full-quality 20-step output is unreachable unless the operator changes `steps`
manually, which drops the adapter entirely and silently.

**Suggested implementation.** An adapter editor listing `video.adapters` from
the card (name, trained steps, default strength, trigger and description once
G21 lands), an explicit "full quality (no adapter)" entry, and a strength
slider.

### G23 — No path to the wider adapter ecosystem
**Repo:** Skulk (card/registry policy)

**What's missing.** Adapters reach a render only if pinned on a signed card.
The ecosystem SGLang documents is much larger: `larryvrh/MiniMax-H3-Turbo-Lora`
(9-step, "recommended speed/quality balance"), `lightx2v/Minimax-h3-Turbo`
(5-step, `--lora-alpha 8`), `fal/MiniMax-H3-Realism-People-LoRA`, plus whole
alternative checkpoints —
`FastVideo/FastVideo-FastH3-4-step-Preview-v1-VSA-DataFree` (T2VA only, VSA
sparse attention), `OpenVDN/vdn-minimax-h3` (VDN-H3), and
`WarmBloodAban/Minimax-h3_Singularity`, a hybrid that serves t2va, fl2va
**and** ref2va from one pipeline.

**Suggested implementation.** Nothing here weakens the trust model; make card
authoring cheap. A `tools/` generator that emits a valid
`[[video.companions]]` block from a Hub repo + revision + filename (resolving
size and object id from the Hub tree), so adding a qualified adapter is a
reviewed one-file change. Separately, the Singularity hybrid is a placement
question in its own right: one resident model instead of two 42 GB cards
(see G42).

---

# E. Card truth that is declared and not enforced or not surfaced

### G24 — Reference clip duration limits are declared and never checked
**Repo:** Skulk

**What's missing.** The Ref2VA card declares `clip_min_seconds = 2`,
`clip_max_seconds = 15`, `total_clip_seconds = 15`.
`Skulk/src/skulk/api/main.py:11291` checks **counts only**. Nothing anywhere
reads the three duration fields.

**Why it matters.** Upstream is explicit (README, Model Variants): videos
"≤ 3 clips; each clip must be 2–15 seconds long; total duration ≤ 15
seconds", same for audio, "Maximum number of files across all input types is
12". An over-long clip is discovered by ComfyUI after the job is placed,
staged and started — minutes of GPU time to reach an error the API could have
returned instantly.

**Suggested implementation.** Probe duration at attachment-read time in
`_read_video_attachments` (a container header parse suffices; `media.py`
already walks ISO-BMFF boxes for image dimensions, so `mvhd`
duration/timescale is a small step) and enforce all three fields before the
job is created. Return the specific limit exceeded, not "reference attachments
exceed the model's limits".

### G25 — The Studio does not parse `reference_limits`; three different caps exist
**Repo:** skulk-video-studio

**What's missing.** `VideoContract` (`skulk_api.py:84`) parses `modes`,
durations, the frame and canvas grids, `aspect_ratios`, `audio_output`,
`default_steps` and `adapters`. It does **not** parse `reference_limits`,
`audio_sample_rate` or `audio_channels`, all of which `/v1/models` projects.

Three caps disagree: the Studio's `MAX_REFERENCES = 16`, Skulk's
`MAX_VIDEO_REFERENCES = 16`, and the card's `max_files = 12` with 9/3/3
per kind.

**Why it matters.** `plan_render` promises "a plan that resolves here is a
request the route accepts" (`planning.py` docstring). With reference limits
invisible, a ten-image Ref2VA plan resolves cleanly and then eats a 400.

**Suggested implementation.** Add the three fields to `VideoContract`, enforce
per-kind counts and `max_files` in `plan_render` with messages that name the
limit, disable "add reference" once a kind is full, and show real audio facts
("32 kHz stereo") instead of the hard-coded `mp4 · 24 fps · 2ch` in
`Graph.tsx`.

### G26 — Imported media has no duration; only images are probed
**Repo:** skulk-video-studio

`AssetRecord` carries `width`/`height` for images only, via
`media.dimensions_from_header`. No `duration_seconds`, sample rate, channel
count or video poster frame. It blocks G24's client-side counterpart and G18's
trim UI, and makes the library hard to work in — an audio reference is a hash
and a filename with no indication whether it is 3 s or 3 minutes.

**Suggested implementation.** Extend `media.py` with a bounded container
probe: ISO-BMFF `mvhd` for MP4, RIFF `fmt `/`data` for WAV, Ogg/FLAC/MP3
headers for the rest — header-only reads, no decoding, no ffmpeg in the child.
Add the fields to `AssetRecord` and render them on `AssetTile`.

### G27 — `video.aspect_ratios` is parsed and unused
**Repo:** skulk-video-studio

Closed by G15's fix; listed separately because it is the general pattern — we
parse card truth and then hard-code a literal in the UI. A convention test in
`web/` asserting that `FramePicker`'s options derive from the readiness report
rather than a literal would stop it recurring.

---

# F. Output and the 2K path

### G28 — No 2K output, and no statement of why
**Repo:** skulk-video-studio, Skulk

**What's missing.** H3 advertises "up to 2K" everywhere — the header, the spec
table, both ComfyUI template notes. We render 768p and nothing says why.

**The open-weight constraint is real.** H3-Regenerate-2K is not open-sourced:
"Due to the complexity of the system, this module is not yet open-sourced. We
will release it once it is ready." (README.) The only route today is
`POST $MINIMAX_API_BASE/v2/video_regeneration` with the 768p result as a
`base_video` content part (base64 data URL or public URL) plus the original
expanded prompt — see `scripts/readme/full-2k-t2va-h3-regenerate-2k.sh`.
The same platform also hosts `/v2/h3_context_ir` (the real Context-IR, which
would close G6 by a different route) and `/v2/video_generation` (direct
generation at 2K).

**What it costs to use.** These calls send the rendered video and the full
prompt to a third party, which is a different privacy posture from the rest of
the child ("Nothing leaves the fleet", README). It is a posture change, not a
blocker, and it needs to be explicit wherever it appears.

**Suggested implementation.**
1. Say the true thing now, for free: put the 768p ceiling and its reason in
   `video.readiness` reasons, the plan's notes, and the README.
2. An upscale durable operation that posts a finished local render for 2K
   regeneration. It cannot ride `video.render`: a steward exposure is one per
   descriptor, keyed by `qualified_id`, and render's is `risk="effect"` where
   a paid off-fleet call is `billable`. It is therefore one of the two
   reserved slots (Open question 2), an operation descriptor exposed as
   `behavior="operation", risk="billable"`:
   off by default behind a setting, the API key through `credential_inputs`
   and the write-only credential store (G44) rather than `StudioSettings`,
   a per-render confirmation naming exactly what is uploaded, and its own
   steward risk class. The existing operation journal already gives it
   restart-safe reconciliation.
3. Optionally the same for `/v2/h3_context_ir` as a selectable refine
   backend beside the local one, so the two can be compared directly.
4. Watch for the H3-Regenerate-2K release and revisit the local path.

### G30 — A good take can be evicted; nothing can be protected
**Repo:** skulk-video-studio

`RenderStore._prune` (`render.py:408`) deletes the oldest clips beyond
`StudioSettings.keep_renders` (default 32) on every completion, and nothing
marks a render keep-forever. A 15-second H3 render costs minutes of exclusive
GPU time on the fleet's only video host; a shot series (G29) burns thirty-two
quickly.

**Suggested implementation.** A `keep` flag on the render journal row, set
through a render verb, skipped in `_prune`, with a pin control on
`RenderDetail` and `RenderCard`. Cap the protected set so the flag cannot
defeat the bound entirely, and say so in the plan when the ceiling is reached.

*(G29 has moved to section N with the rest of multi-shot.)*

---

# G. Dialogue, languages and on-screen text

### G31 — No authoring support for the dialogue markup H3 is trained on
**Repo:** skulk-video-studio

**What's missing.** H3 has a dedicated dialogue syntax with tokenizer support:
"We add several special tokens, such as `<d>`, to the tokenizer configuration.
When using H3, the tokenizer and associated configuration files provided in
the H3 repository are required." (README, H3-Encoder.) The base guide (§4.4) specifies the
full form — a speaker tag `(S1)`, then
`<d>[English] Follow the wind, live free.</d>` — and the model README lists
eleven stably supported languages (Arabic, Chinese, English, French, German,
Italian, Japanese, Korean, Portuguese, Russian, Spanish).

Our compose surface is one free-text area. Nothing says the syntax exists,
nothing validates balanced `<d>` tags or known language tags, nothing counts
speaking time against the clip length.

**Suggested implementation.** A structured dialogue strip beside the prompt:
rows of (speaker, language, line), a language select restricted to the eleven
with an "other (varying support)" escape, rendered into the exact
`<Subject N> (S1) … <d>[Language] …</d>` form. Validate before
`plan_render`: balanced tags, known language tags, a words-per-second check
against `seconds`. Feed the same structure to the refiner as facts.

### G32 — No help for on-screen text
**Repo:** skulk-video-studio

`base-en.txt` §4.5 has rules for visible scene text, and
`music-video-subtitle-generator` is an entire upstream skill about beat-synced
typography. We offer nothing. Best solved as a skill (section A) with a
template rather than bespoke UI; listed so it appears on the register.

---

# H. Licensing and compliance surface

### G33 — The license surface is correct but thin
**Repo:** skulk-video-studio

**What's there.** The display-name requirement is honoured throughout
(`MODEL_DISPLAY_NAME`, `LegalFooter`, the surface titles), `NOTICE` ships with
the artifact, and the cards carry the territorial notice in `license.notice`,
propagated through `RenderPlan.license_notice`.

**What's missing.** MiniMax publishes `docs/QA-about-License.md` explaining the
EU/UK/South Korea/US scope and — importantly — that organisations in those
regions **can apply for a formal license**
(https://platform.minimax.io/h3-license). Our notice states the exclusion and
stops, which reads as "you cannot use this" when the accurate reading is "not
without a license you can apply for".

**Suggested implementation.** Add the application-form URL and a link to the
Q&A to the cards' `license` section and render both in `LegalFooter` and the
plan.

### G34 — Absent local safety guardrails are unmentioned
**Repo:** skulk-video-studio (docs)

The README documents automated moderation on the hosted path: "User-submitted
text, images and videos, as well as enhanced prompts, are subject to automated
moderation… These guardrails do not affect the Licensee's obligations under
the MiniMax H3 Community License." A local deployment has none of that and the
obligations still apply. Say so in the README and first-run screen. A
documentation gap, not a request to build a filter.

---

# I. Graph mode

### G35 — Graph mode is a fixed diagram, not an editor
**Repo:** skulk-video-studio

**What's missing.** As first written, `Graph.tsx` rendered five `NodeCard`s
at literal coordinates (`x={80} y={90}`, `x={700} y={120}`, …) joined by
four `Wire`s at literal endpoints; the shape was always SOURCES → INTENT →
GUIDE·REFINE → MODEL → OUTPUT, nothing could be added, removed, connected,
disconnected, moved, or renamed, and the canvas was drawn at
`max(100%, 1260px)` and scrolled rather than reflowing. **Since the
graph-mode arc (U6):** the graph is derived from the shot document and the
reviewed plan by one pure function (nodes, typed ports, wires with their
states), laid out by a deterministic tidy, drawn on a canvas that pans, zooms
about the cursor and fits; nodes move by drag and by arrow keys with their
positions kept, fold and unfold, and every pin is edited on its node with
the plan following; the model node unfolds the engine chain the plan implies
as a readout, and a sweep hangs off the output as branches. What remains of
this entry is connection editing (adding, removing, rewiring nodes), which
the design defers to the engine-tier arc.

**Why it matters.** It is a diagram of the fixed pipeline, so it shows the user
what the app already does and cannot show them anything they composed. Every
affordance a node graph exists for is absent.

**Suggested implementation.** See "The expanded form: the plan as the graph"
in [`control-surface-design.md`](control-surface-design.md), which reframes
this entry: the graph is not a workflow to assemble but the render plan
expanded, with every resolved decision showing its provenance and its
alternatives and open to being overridden. That reading also subsumes G36,
G37, G38, G39 and G53, and its precondition is a small one — provenance and
alternatives on every `RenderPlan` field.

The mechanical shape underneath it: a typed graph
document (G37) rendered by `NodeCanvas`, node types drawn from a registry
(source, prompt, skill, refine, model, render, output, and later shot/assemble
— see N), ports typed by what they carry (`media`, `prompt`, `model`,
`latent`), drag-to-connect with type checking, drag-to-move with persisted
positions, and the existing compose screen becoming the inspector for the
selected node rather than a separate authoring surface. `NodeCanvas`, `Wire`,
`Port`, `NodeCard` and `AddNodePalette` already exist and are already tested.

### G36 — The canvas's own editing affordances are wired to nothing
**Repo:** skulk-video-studio

**What's missing.** `NodeCanvas.types.ts` declares `onAddNode`, `onFit`, `onTidy`, `zoom` and
`onZoom` ("Resets the zoom; without it the read-out is inert").
As first written, `Graph.tsx` passed `toolbar legend zoom={100}` and neither
callback, so the toolbar's add button did nothing and the zoom read-out was
inert by the component's own contract. **Since the graph-mode arc (U6):**
`Graph.tsx` wires `onFit`, `onTidy` and `onZoom`, the read-out shows the
live zoom, the canvas pans and zooms about the cursor, and nodes move with
their positions kept; what remains of this entry is the add button and
`AddNodePalette`, still built, tested, storied, and **imported by zero
non-own files**.

**Why it matters.** Someone scaffolded the editable graph and stopped. The
components are the expensive part and they already pass CI.

**Suggested implementation.** Falls out of G35; noted separately because it is
the concrete evidence of how far the scaffolding already goes.

### G37 — No graph document model to save, version or share
**Repo:** skulk-video-studio

**What's missing.** There is nothing to persist. `composer` is a single flat
draft in memory (`prompt`, `mode`, `seconds`, `aspect`, `size`, `steps`,
`seed`, `lora`, `model`, `audio`, `takes`, `references[]`). A graph needs a
typed document: nodes with ids, types, positions and parameters; edges with
typed endpoints; a revision; a digest.

**Why it matters.** Without it nothing in the graph can be saved, re-opened,
duplicated, diffed, exported, handed to a skill, or turned into a proposal for
the steward to approve. It is the precondition for G38, G60 and most of
section N.

**Suggested implementation.** A `GraphDocument` contract in `contracts.py`
persisted in the SDK `Database` (G49), versioned, with a digest computed the
same way `RenderPlan.plan_digest` is so a reviewed graph can be approved and
re-validated. `composer` becomes a projection of the selected node's
parameters rather than the source of truth.

### G38 — The graph cannot branch or fan out
**Repo:** skulk-video-studio

One prompt, one model, one output. There is no way to express "the same prompt
through two adapters", "one refinement into three canvases", "these four shots
in order", or "this reference feeds shots 2 and 5". `takes` is the only
fan-out and it varies the seed alone (`sweeps.ts:seedAt`). A graph whose only
topology is a line is a picture of a pipeline.

### G39 — The graph cannot represent the engine graph it drives
**Repo:** skulk-video-studio, Skulk

Skulk builds a real ComfyUI graph — `UNETLoader`, `LoraLoaderModelOnly`,
`MiniMaxH3SigmaShift`, `CLIPLoader`, two `VAELoader`s,
`MiniMaxH3ImageToVideo` or `MiniMaxH3ReferenceToVideo`, chained
`MiniMaxH3AddGuide`s, `KSamplerSelect`, `BasicScheduler`, `BasicGuider`,
`SamplerCustomAdvanced`, `VAEDecode`, `VAEDecodeAudio`, `CreateVideo`,
`SaveVideo` (`graph.py:build_prompt`). The Studio's MODEL node is one opaque
box. The `comfy` surface that would show the real thing is a bare external
link the operator configures by hand, and the engine binds loopback on the
render host, so it usually does not open (G47).

**Suggested implementation.** Skulk could return the resolved
`ComfyPrompt` (it is pure and already deterministic) on the plan or a
diagnostics route, and the Studio could render it read-only as an expandable
sub-graph inside the MODEL node — the engine graph as *evidence*, next to the
operator graph as *intent*. That also gives G10–G13 somewhere honest to
display their resolved values.

---

# J. Model lifecycle from inside the Studio

### G40 — The Studio can see placement and cannot place
**Repo:** skulk-video-studio

**What's missing.** `skulk_api.py` calls exactly four: `/state`,
`/v1/models`, `/v1/chat/completions` and the `/v1/videos` family. Skulk
exposes `POST /place_instance`, `GET /instance/previews` and
`GET /models/requirements`.

**Why it matters.** `plan_render` emits "the model is not placed on any node;
a start will fail until it is", and `Settings` shows a `not placed` pill — and
neither offers a remedy. The operator must leave the Studio, open the Skulk
dashboard, place the card, and come back. For a capability meant to showcase
what capabilities can be, the showcase stops at read-only.

**Suggested implementation.** Fleet verbs (`preview`, `place`, `stop`,
`download`, `status`) wrapping the
placement and download routes, `governed` effect so it rides the existing
approval path, with a steward exposure so the fabric can be asked to place the
card. These verbs cannot fold into `video.readiness`: the SDK admits no
`behavior="read"` exposure on a governed manifest and no `operation`
exposure on a descriptor that is not a durable operation, so effect verbs on
the readiness descriptor would be unexposable to the steward. They are the
other natural claimant of the two reserved slots (Open question 2): a durable
operation (placement and downloads take minutes), exposed as
`behavior="operation", risk="effect"`.

### G41 — Cannot start or observe a model download
**Repo:** skulk-video-studio

Each H3 card is ~42 GB (`storage_size.in_bytes = 42470585471`;
`artifact_bundle.download_size` 48.7 GB and 46.7 GB). `POST /download/start`
exists and Skulk carries non-terminal `DownloadPending`/`DownloadOngoing`
telemetry projected through `/state`. The Studio shows none of it, so the
first-run experience for an unprovisioned fleet is a readiness screen that
says no and stays that way.

### G42 — Cannot free VRAM or switch checkpoint partitions
**Repo:** skulk-video-studio

Both cards declare `min_vram_gib = 64` and ~42 GB of weights. On most hosts
only one partition is resident at a time, so moving between `fl2va`/`t2va` and
`ref2va` is an unplace/place cycle — which the Studio cannot perform. Worse,
`choose_model` (`planning.py:62`) will pick a card serving the requested mode
whether or not it is resident, and only `render_host` notices, as a warning.
Attaching a reference silently switches the target card.

**Suggested implementation.** Falls out of G40. Separately: make the mode
control show which partition each mode needs and whether it is resident, so
the switch is a visible act rather than a surprise.

### G43 — Resident-partition visibility is capped and patched around
**Repo:** skulk-video-studio

`LaneReport.placed_models` is `max_length=4` and `ReadinessReport.default_host`
exists specifically because "the lane's placed list is bounded and may not show
it" (its own field description). The projection is lossy by construction, and
the Studio compensates for the default card only.

---

# K. Capability-platform surface the showcase does not showcase

The Studio is meant to demonstrate what a Skulk capability can be. These are
platform facets it does not exercise.

### G44 — No `credential_inputs`; the write-only credential store is unused
**Repo:** skulk-video-studio

`Manifest.credential_inputs` (up to 16) feeds the provisioned node credential
store, the platform's write-only secret path. The Studio declares none, so the
showcase never demonstrates it — and the hosted-2K path (G28) has nowhere safe
to put an API key, since `StudioSettings` is explicitly "no secrets live here".

### G45 — Steward exposure covers two of six descriptors
**Repo:** skulk-video-studio

`build_manifest` exposes `video.render` and `video.refine` to the steward, both
`risk="effect"`. `video.plan`, `video.readiness` and `video.assets` are not
exposed (nor is `video.takes`, added in U5), so the fabric's own assistant cannot answer "can we render right
now?", "what is in the video library?" or "what would this render cost?" —
the read-only, zero-risk questions a resident assistant is best at.

**Suggested implementation.** Two `StewardExposure` entries with
`behavior="read"`, `risk="observation"` for `plan` and `readiness`, the two
descriptors that only answer; `assets` imports, labels and removes files
(`contracts.py:680-690`), so it fits an observation policy only once its
listing is split into a read-only descriptor of its own. Not possible as the
SDK stands: its manifest validator accepts a
`read` exposure only when the whole manifest's `effect` is `read`
(`contracts.py`, "steward effect classification does not match manifest"),
and the Studio's is `governed`. The gap is therefore a platform one first: the
SDK needs a per-descriptor effect, or a read exposure admitted on a governed
manifest for descriptors that are themselves read-only. `video.takes` stays
out either way: it deletes, and it is not a durable operation, so neither
exposure class fits it.

### G46 — No Studio-authored descriptor annotations
**Repo:** skulk-video-studio

`Descriptor.annotations: dict[str,str] | None` exists for machine-readable
hints. The SDK's `operation_descriptor` stamps `{"skulk.operation": "1"}` on
`video.render` and `video.refine` (its own durable-operation marker); the
four descriptors the Studio builds itself leave it `None`, and nothing reads
a Studio-authored hint.

### G47 — The `comfy` surface is a hand-configured link that rarely opens
**Repo:** skulk-video-studio

`StudioSettings.comfy_url` must be set by the operator, and its own docstring
says "the engine binds loopback on the render host, so the link opens only
from a browser there or through the operator's own tunnel. Unset leaves the
surface not ready." So the second of the Studio's two surface slots is usually
a dead entry. `Surface.kind="proxied"` is the right answer and is platform-
gated ("withheld from every projection until the proxy contract is
qualified"). Worth recording as a platform dependency rather than a Studio
defect, and worth deciding whether to withdraw the surface until it can be
proxied.

### G48 — No guided first-run setup
**Repo:** skulk-video-studio

`FirstRun.tsx` is a static teaser: `AddReference` buttons wired to
`() => undefined`, three `<Button disabled>`, hard-coded facts (`4 s`,
`16:9 · 1344×768`, `4 · fastest`). A real first run has work to do — confirm
the API URL, find the H3 cards, download 42 GB, place one, verify a lane —
and the platform has facets for exactly this (Skulk's `NodeSetupProvider`,
`NodeSetupActionsProvider` and `NodePreflightProvider`; the Studio's manifest
currently declares only the SDK's `preflight_profile="local"`).

**Suggested implementation.** Turn FirstRun into a real checklist driven by
`video.readiness` reasons, with each step actionable once G40/G41 land.

### G49 — Durable state is files and one journal, not a model
**Repo:** skulk-video-studio

The SDK ships `Database` (SQLite with explicit transaction ownership and a
host lock). The Studio uses it for the render and refine journals only. Asset
labels live in a `labels.json` beside the entries; there is no index for
skills, shots, presets, graph documents or pins. Every feature in sections A,
I and N needs durable structured state, and the pattern for it already exists
in the SDK.

### G78 — The Settings screen cannot change any setting
**Repo:** skulk-video-studio

`Settings.tsx` renders a `NavList` of sections and, inside them, a readiness
report, a model list, lane status and the license notice. There is not one
input, and the `SettingRow` component — built, typed, storied and tested — is
imported by zero files. All seven `StudioSettings` fields (`skulk_api_url`,
`default_model`, `render_timeout_seconds`, `keep_renders`, `refine_model`,
`refine_timeout_seconds`, `comfy_url`) arrive from the owner through
`startup.configuration` (`child.py:104`) and are editable only in the Skulk
Plugins dashboard.

That is the correct trust boundary for ordinary configuration, and it is also
why a user who opens "Settings" in the Studio and finds nothing settable has
no idea where to go. At minimum the screen should show each effective value
with its source and link out; more ambitiously the child could expose a
configuration facet so the app can edit its own settings.

---

# L. Web app craft

### G50 — No localization
**Repo:** skulk-video-studio

Every user-visible string is a hard-coded English literal. Skulk's own
dashboard is Tolgee-driven with a bundled `skulk` namespace and a build-time
language list; the Studio has no `i18n/` directory and no `t()`. MiniMax ships
its own skills bilingually (`SKILL.cn.md`), and H3 generates dialogue in
eleven languages — an English-only shell around a multilingual model.

**Suggested implementation.** Mirror Skulk's arrangement: Tolgee, a
`video-studio` namespace, bundled English fallback at
`web/src/i18n/en/video-studio.json`, `VITE_TOLGEE_CDN_PREFIX`, `t()` with
English fallbacks and no `<T>` component.

### G51 — Dark-only, single palette, no tokens for a second
**Repo:** skulk-video-studio

`theme/theme.ts` defines one palette. No `prefers-color-scheme`, no light
mode, no theme switch, and colours like `rgba(147, 174, 223, 0.06)` appear
inline in `Graph.tsx` rather than as tokens. Skulk's dashboard rule — "components
must never branch on the theme name; all variation lives in tokens" — cannot
be satisfied here because there is only one theme to vary.

### G52 — Effectively desktop-only
**Repo:** skulk-video-studio

One `@media` rule in the entire app (reduced motion). `Compose`'s `Body` is a fixed
`minmax(0,1fr) rail` grid; the graph is drawn at `max(100%, 1260px)` and
scrolls. Nothing collapses, nothing reflows. A reviewer opening the Studio on
a tablet gets a horizontally scrolling desktop layout.

### G53 — No comparison view for sweep takes
**Repo:** skulk-video-studio

A seed sweep produces N takes of one shot. `RenderDetail` lists them and plays
one at a time. There is no side-by-side, no synced scrub, no A/B toggle, no
grid, no "keep this one" — which is the entire purpose of running a sweep.
`diff.ts` provides a word diff, but for prompts, not for output.

### G54 — Thin keyboard and command surface
**Repo:** skulk-video-studio

`⌘K` opens the model picker inside the graph only; `⌘F` focuses library
search; `⌘↵` renders. There is no global command palette, no shortcut to
switch views, no take navigation (`[` / `]`), no shortcut help. The
`Menu/keys.ts` helper exists for menus only.

### G55 — Accessibility attended but unaudited
**Repo:** skulk-video-studio

`aria-label`s are present throughout, focus rings are themed, and
`GlobalStyle.ts:25-35` stops every animation and transition under
`prefers-reduced-motion: reduce` (covering the `Wire` flow and
`ProgressBar`), which is more than most apps start with. Not done: any audit,
keyboard access to the graph, and — notably for a model that generates speech — no caption or
transcript track on `VideoPlayer`, which G63 would supply.

---

# M. Observability and cost

### G56 — Render estimates are two hard-coded constants that never learn
**Repo:** skulk-video-studio

`SECONDS_PER_STEP: Final = {"comfy-cuda": 23.0, "comfy-rocm": 150.0}` and
`STAGING_SECONDS: Final = 180` (`planning.py:30-36`), scaled linearly by pixel
count. Any lane not in that dict returns **no estimate at all**
(`estimate_seconds` returns `None`). Meanwhile Skulk records real figures per
`(hardware class × model × engine+backend × quant)` with p50/p90 TTFT and
throughput, exposed at `GET /v1/diagnostics/performance-envelopes` (+
`/cluster`), and every finished job already returns `VideoStatsInfo` with
`steps`, `seconds_per_step`, `total_generation_time` and `peak_memory_bytes`.

The estimate also has no frame-count term: `estimate_seconds(lane, steps,
width, height)` gives a 15 s clip and a 4 s clip at the same canvas the same
figure, while the per-step time grows with the clip. The render journal on
the capability host holds three 768×768 renders on the GB10 at 4.46 s, 7.29 s
and 12.25 s: 27 s, 46 s and 88 s per step, and 1756 s wall for the 20-step
12.25 s clip against an estimate of 640 s.

**Suggested implementation.** Keep the constants as the cold-start prior, add
frames to the model, then refine from observed `VideoStatsInfo` on this fleet (the operations journal
already stores every result), and optionally read the envelopes route. Show
the estimate's basis — "measured on this host, 7 renders" versus "default
figure" — so an operator knows whether to trust it.

### G57 — No queue view
**Repo:** skulk-video-studio

Two independent bounds govern throughput: Skulk's `MAX_ACTIVE_JOBS` per API
node and the manifest's `OperationBounds.max_queued = 8`. Neither is shown. A
six-take sweep against a busy host gives no indication of position, wait, or
which bound is binding. `ReadinessReport.busy` is a single boolean.

### G58 — No cost or GPU-time accounting
**Repo:** skulk-video-studio

Every completed job returns steps, seconds per step, total generation time and
peak memory, and the Studio stores them on `RenderResult` — and never
aggregates. No per-session GPU-minutes, no per-shot rollup, no "this sweep
cost 40 minutes of the render host". On a fleet with one video-capable host
this is the scarcest resource in the system.

### G59 — No tracing hook
**Repo:** skulk-video-studio

Skulk has cluster-scoped tracing (`SetTracingEnabled`, `TracesCollected`,
`/v1/traces*` and `/v1/traces/cluster*`). The Studio cannot turn it on for a
render it is debugging, nor link to the resulting trace.

---

# N. Multi-shot, timeline and post

### G29 — No multi-shot assembly, stitching or scoring
**Repo:** skulk-video-studio

**What's missing.** The Studio renders single clips and keeps them. No
timeline, no concatenation, no cross-clip continuity, no BGM matching, no
export of an assembled film.

**Why it matters.** Every one of the eight upstream style skills ends in
assembly: `3d-animation-short-generator` finishes with "full-film assembly
with BGM; final video must remove all storyboard artifacts";
`music-video-subtitle-generator` outputs "stitching guidance";
`brand-promo-video-generator` "completes assembly and pre-delivery review".
With a 15-second ceiling, every real deliverable is multi-shot.

**Suggested implementation.**
1. **Shot series** — an ordered list of shots sharing a model, canvas and
   continuity notes, each with its own prompt and references, rendered
   independently and shown as a strip. Mostly a data-model change on top of
   the existing `batch` field and `sweeps.ts:grouped()`.
2. **Assembly** — concatenate the selected take of each shot into one MP4.
   Stream-copy where encode parameters match (they will: same canvas, same
   24 fps, same codec), so the common case needs no re-encode and no ffmpeg
   dependency in the child.
3. **Export** — the assembled film plus a manifest of what produced it.

### G60 — No project or scene above a render
**Repo:** skulk-video-studio

Shots, takes, assets, prompts and refinements have no common parent. Nothing
can be re-opened, duplicated, exported or shared as a unit, and there is no
natural home for a skill's working state. A `Project` is the precondition for
G29 and the natural owner of a `GraphDocument` (G37).

### G61 — No continuity carry-over between shots
**Repo:** skulk-video-studio

"Use the last frame of shot N as the first frame of shot N+1" is one frame
extraction plus one asset write plus one reference, and it is the cheapest
continuity tool FL2VA makes available. Not offered. (The thumbnail path
already extracts frame 0 via `ImageFromBatch` in `graph.py`; a last-frame
variant is the same node with a different index.)

### G62 — No audio post
**Repo:** skulk-video-studio

Every clip carries a 32 kHz stereo track generated jointly with the picture.
There is no track view, no level match across shots, no music bed, no ducking
under dialogue, no mute-and-replace. Cross-shot loudness drift is the most
audible artefact of assembling independently generated clips.

### G63 — No subtitles or captions
**Repo:** skulk-video-studio

We author the dialogue (G31) or could transcribe it with the fleet's
`stt@1.0.0`, and we render a player with no caption track. A subtitle sidecar
would also feed G55.

---

# O. Hygiene

### G64 — Five components are built, tested, storied and imported nowhere
**Repo:** skulk-video-studio

`AddNodePalette`, `Select`, `Tooltip`, `ActionPill` and `SettingRow` each have a `.tsx`,
`.types.ts`, `.stories.tsx`, `.test.tsx` and `index.ts`, pass
`convention.test.ts`, and are imported by zero non-own files. The repo's rule
is "A component without a story or a test does not exist"; the converse
deserves one too — a component with both that nothing imports is either a
missing feature (`AddNodePalette` → G36; `Select` → G22's adapter picker;
`SettingRow` → G78's unsettable Settings screen; `Tooltip` → the unexplained
facts all over compose) or dead code.

### G65 — A refinement can be 12,000 characters; a render accepts 8,000
**Repo:** skulk-video-studio — **defect**

`RefineResult.prompt` is bounded at `MAX_REFINED_CHARS = 12000`
(`contracts.py:49,416`). `RenderRequest.prompt` and `RefineRequest.prompt` are
bounded at `MAX_PROMPT_CHARS = 8000` (`contracts.py:47,187,348`), matching
Skulk's `MAX_VIDEO_PROMPT_CHARS = 8000`. `refiner.ts:47` adopts the refined
text with `set({ refined: result.prompt })` and no clamp.

So a rewrite between 8,001 and 12,000 characters is produced, accepted,
displayed, adopted into the composer — and then refused by the child's own
`RenderRequest` validation when the operator hits Render. The comment on
`MAX_REFINED_CHARS` says the higher bound is deliberate ("a rewritten prompt
is bounded above the request bound"), so the intent was presumably to allow
the operator to trim; nothing tells them they must, and nothing shows them the
overage.

**Suggested implementation.** Show remaining characters against the 8,000
render ceiling on the refine review and the prompt surface, mark the
over-limit tail, and add a `RefineResult` warning when the rewrite exceeds the
render bound. Alternatively raise `MAX_PROMPT_CHARS` to 12,000 — but that
needs Skulk's `MAX_VIDEO_PROMPT_CHARS` raised in step, and the H3 text encoder
has its own context limit, so the display-and-warn route is the safe one.

### G66 — No draft persistence; a reload loses the prompt
**Repo:** skulk-video-studio — **defect**

No `persist` middleware, no `localStorage`, no `sessionStorage` anywhere in
`web/src`. `composer` is in-memory Zustand. A refresh, a crash, or an
accidental navigation loses a long structured prompt, its references and its
reviewed plan. Structured H3 prompts run to thousands of characters and take
real effort (or a GPU-minute of refinement) to produce.

**Suggested implementation.** Persist the composer draft and the session view
to `localStorage` behind a schema version, or — better once G37 and G60 exist
— persist the graph document server-side in the child's own database so a
draft survives a browser change, not just a reload.

---

# P. Encoder, container and runtime policy

The delivered file and the process that produces it have knobs too. All of
these are constants in `Skulk/src/skulk/worker/runner/comfy/`.

### G71 — `UNETLoader.weight_dtype` is pinned; the fp8 variants are unreachable
**Repo:** Skulk

`graph.py` loads the transformer with `weight_dtype="default"`. The node
accepts `default | fp8_e4m3fn | fp8_e4m3fn_fast | fp8_e5m2`
(`ComfyUI/nodes.py:987`), where `fp8_e4m3fn_fast` additionally sets
`fp8_optimizations`. On a 20.9 GB transformer against a `min_vram_gib = 64`
card this is the headline memory/speed dial.

**Caveat worth qualifying before exposing it:** our bundled transformer is
already `int8_convrot`, so casting it may be a no-op or worse. The knob is
real for BF16 and FP8 community variants (G23) and should probably be gated
on the card's declared `quantization` rather than offered blindly.

### G72 — `CLIPLoader.device` is pinned; the text encoder cannot go to CPU
**Repo:** Skulk

`graph.py` loads the text encoder with `device="default"`. The node accepts
`default | cpu` (`ComfyUI/nodes.py:1015`), which sets both load and offload
device to CPU. The H3 text encoder is Qwen3-VL-32B at **15,687,142,551 bytes**
— a quarter of the card's VRAM floor — and it runs once per render before
sampling starts. Moving it to CPU is the classic way to fit H3 on a smaller
card, and it is unreachable.

### G73 — Container, codec and quality are fixed
**Repo:** Skulk

`graph.py` writes `SaveVideo` with `format="mp4"` and `format.codec="h264"`
and sets no quality. The node offers `format` ∈ `auto | mp4 | mkv | webm` and
`codec` ∈ `auto | h264 | av1` (webm: `auto | av1`), and each codec carries an
encoding object with **`crf`** — h264 default 23 over 0–51, av1 default 30
over 0–63 (`comfy_extras/nodes_video.py`). Both templates use `auto`/`auto`.

So there is no quality or file-size control on the delivered clip, no AV1, and
no mkv or webm. For a studio whose output is the product, the encode ladder is
not a detail.

### G74 — No 10-bit or HDR output
**Repo:** Skulk

`CreateVideo` accepts `bit_depth` ∈ `auto | 8 | 10` and `color_space` ∈
`sRGB | HDR | HDR PQ` ("HDR selects BT.2020/HLG and HDR PQ selects BT.2020/PQ").
`graph.py` passes only `images`, `fps` and `audio`, so every render is 8-bit
sRGB. `SaveVideo`'s own tooltip confirms the path exists end to end: "H.264
and AV1 re-encoding support SDR, HDR (HLG), and HDR PQ."

### G75 — ComfyUI memory policy is not settable, and the CUDA lane gets nothing
**Repo:** Skulk

`server.py` launches ComfyUI with plumbing flags only — `--listen`, `--port`,
`--disable-auto-launch`, `--disable-all-custom-nodes`, `--disable-api-nodes`,
`--disable-metadata`, `--extra-model-paths-config`, and the four directory
flags. The only memory policy anywhere is `ROCM_LAUNCH_FLAGS = ("--bf16-vae",
"--disable-mmap", "--cache-none")` (`runner.py:100`), applied to the ROCm lane
and nothing else.

Nothing exposes ComfyUI's residency and caching controls (`--lowvram`,
`--highvram`, `--novram`, `--reserve-vram`, `--cache-none`, `--cache-lru`),
the attention backend, or `--fast`. These are node-level operational choices,
not per-render ones, so the natural home is `NodeResources` / an engine
setting rather than the video request — but today there is no home at all, and
the CUDA lane runs with ComfyUI's stock defaults on a 42 GB model.

### G79 — `ConcatenateVideo` exists in core ComfyUI and is unused
**Repo:** Skulk

`comfy_extras/nodes_video.py` ships `ConcatenateVideo`: up to 100 segments,
"Concatenates videos in order **without decoding compatible encoded inputs**",
with an optional `complete_audio` input that "Overrides audio carried by the
input videos". That is the assembly step of G29 and the scoring step of G62,
already written, already stream-copying, already able to lay one soundtrack
across a cut sequence.

It means assembly does not have to be built in the child at all: a
`VideoAssembly` task could run the same ComfyUI process over finished
renders. Noting it as a knob because the capability is present in the engine
we already run and nothing reaches it.

### G80 — Advanced sigma-schedule nodes are unreachable
**Repo:** Skulk

Beyond `BasicScheduler`, ComfyUI ships `SplitSigmas`, `SplitSigmasDenoise`,
`FlipSigmas`, `SetFirstSigma`, `ExtendIntermediateSigmas`,
`SamplingPercentToSigma` and a family of scheduler nodes (`KarrasScheduler`,
`BetaSamplingScheduler`, `PolyexponentialScheduler`, `LaplaceScheduler`,
`VPScheduler`, `ExponentialScheduler`). Our graph is fixed to one
`BasicScheduler`, so none of the schedule-shaping techniques that the wider
community uses on distilled video models can be tried here at all. Low
priority, listed for completeness: this is the tail of the knob inventory, not
its head.

---

# Verified non-gaps

Recorded so they are not "fixed" later:

- **No negative prompt / CFG scale.** Correct. "The released checkpoints are
  CFG-distilled Omni Transformer model weights" (README); SGLang §3: "CFG
  distillation removes the negative branch." `BasicGuider` (not `CFGGuider`)
  is the right node. SGLang §10 adds that a CFG degree > 1 is accepted for
  compatibility but only recomputes the same branch.
- **`denoise` pinned to 1.0.** Correct. H3's video-to-video is a Ref2VA use
  case with a video reference, not partial denoising: "V2V uses
  `task: "ref2va"` with a `video` or `video_audio` reference; it is served by
  the `Ref2VA` partition and is not a separate public task value." (SGLang §10.)
- **No `num_outputs_per_prompt` / `n`.** Upstream's server supports 1–10 with
  `seed + output_index`; ComfyUI does not, and the Studio's `takes` control
  plus `sweeps.ts:seedAt` reproduces the same semantics as N jobs.
- **Adapter `steps` counts look off by one versus SGLang.** They are not.
  SGLang's `num_inference_steps` counts sigma grid points including the
  terminal zero (an 8-step adapter asks for `9`); ComfyUI's
  `BasicScheduler(steps=N)` yields N evaluations. The cards' `steps = 8` and
  `steps = 4` are right for our engine.
- **`quality: lossless | extra-high | high` (Cache-DiT).** SGLang-specific
  request plumbing with no ComfyUI equivalent.
- **Render stage is not reported.** It is: `VideoChunk.stage` is copied onto
  the job (`Skulk/src/skulk/api/main.py:11394`), projected as
  `VideoResource.stage`, parsed by the Studio (`skulk_api.py:259`) and shown
  in the graph's OUTPUT node.
- **No download of a finished clip.** There is one: `RenderDetail.tsx:209`
  serves `/media/renders/` through a `DownloadLink` with a sensible filename.
- **The guides drifting from upstream.** They have not: both embedded
  constants in `guides.py` hash-match the current
  `skills/h3-prompt-writing/references/*.txt` byte for byte (`2cfebc09…`,
  `1e574f35…`). Worth adding a periodic upstream-hash check to CI so future
  drift surfaces as a failing test.

---

# Dependency map

Which gaps technically require which others. This is a fact about the code,
not a recommendation about order.

```
G49 durable state model
 ├─► G1 skills store ──► G2 authoring ──► G3 selection ──► G4 importer
 │                  │                └──► G5 capability gating ──► image/TTS legs
 │                  └──► G9 shot templates (named presets need no store)
 ├─► G37 graph document ──► G35 graph editor ──► G36 canvas affordances
 │                      ├──► G38 branching ──► G29 shot series ──► G61 continuity
 │                      └──► G39 engine graph inside the model node
 └─► G60 project ──► G29 assembly ──► G62 audio post ──► G63 captions

G40 fleet verbs ──► G41 downloads ──► G42 partition switching ──► G48 guided first run
G44 credentials ──► G28 hosted 2K / hosted Context-IR
G26 media probing ──► G24 duration enforcement
                 └──► G18 reference trim UI
G21 adapter metadata ──► G22 adapter picker ──► G23 ecosystem adapters
G20 embeddings projection ──► effects UI
G14 draft resolutions ──► G56 estimates worth trusting
G31 dialogue authoring ──► G63 captions
```

G19 ControlNet wiring ──► masked regeneration ──► needs a mask-authoring
                          surface (asset library + graph)
G68 clip anchoring ──► video continuation past the 15 s cap ──► supersedes G61
G79 ConcatenateVideo ──► G29 assembly ──► G62 audio post

Standalone, depending on nothing: G6, G7, G8, G10, G11, G12, G13, G15, G16,
G17, G25, G27, G30, G32, G33, G34, G43, G46, G50, G51, G52, G53, G54, G55,
G57, G58, G59, G64, G65, G66, G67, G69, G70, G71, G72, G73, G74, G75, G76,
G77, G78, G80.

Blocked on the platform, not on us: G47 (proxied surfaces), G45 (a read
exposure on a governed manifest), and any live
progress streaming (unary-only descriptors).

---

# Open questions

1. **ControlNet union (G19)** — decided 2026-09-19/20: wire it, in U6, not
   U5. Blocks 5 and 6 of the qualification plan are the run that decides how;
   dropping the 2.3 GB companion is off the table unless Block 5 finds the
   patch inert on the int8 repack.
2. **Descriptor budget.** Decided 2026-09-19/20: no candidate gets a slot of
   its own by default; new areas (skills, fleet/lifecycle, upscale, shots)
   share a descriptor behind a verb discriminator the way `video.assets` and
   `video.takes` do. Two of eight slots stay in reserve, spent only on the
   owner's word. Sharing is bounded by steward policy: an exposure is one
   per descriptor, so verbs that need different classes (a billable off-fleet
   call, a governed fleet effect, a read-only answer) cannot share one. Areas
   whose verbs share one class share a descriptor (skills beside assets,
   shots beside takes); the two effect-class candidates, fleet
   verbs (G40, `effect`) and hosted upscale (G28, `billable`), are the natural
   claimants of the two reserved slots, if the owner grants them. G1, G28,
   G40 and G45 follow this.
3. **Hosted-path posture.** Hosted 2K and hosted Context-IR are in scope. How
   visibly should the boundary be drawn — a setting, a per-render
   confirmation, a distinct badge on any render that touched the hosted path,
   or all three?
4. **Music generation (G5)** — Skulk has no equivalent of
   `hub_generate_music`. Out of scope, a Skulk-side gap, or does H3's own
   `non_diegetic_music` field cover enough of it?
5. **Graph scope (G35).** Is the editable graph the primary authoring surface
   with compose as its inspector, or a second view onto the same document that
   compose also edits? That choice shapes G37's model.
