# Documentation: learning path and H3 background

Start with the [repository README](../README.md) if you are new to capabilities.
The teaching path explains the current application and its authoring interface;
the H3 documents below preserve analysis and design history.

| Read this | To learn… |
| --- | --- |
| [Capability walkthrough](capability-walkthrough.md) | Contracts, startup, SDK usage, a render's lifecycle, authority, reusable patterns and example limits. |
| [Source provenance](source-provenance.md) | Canonical repository, licensing, signed package identity and CI artifact boundaries. |
| [Development guide](development.md) | Public author setup, contributor checks, the isolated owner proof and release-tool boundaries. |
| [Studio implementation reference](studio-reference.md) | Detailed behavior, configuration, durable storage, media collection and learned estimates. |
| [Web guide](../web/README.md) | The ticket-rooted client, stores, two workspaces and packing the UI. |

The authoring SDK and generic publisher tools are public under MIT. The pure
author environment excludes host implementation; contributor integration tests
add the separately distributed runtime. UI stories also run independently.

## Read historical analysis with current code

The gap register is not a current release checklist. Several engine controls,
graph interactions, learned estimates, followed clips and painted regions
have landed since its initial analysis and partial closure table. Verify each
entry against current contracts and tests before treating it as missing.
Likewise, an old platform constraint can change at a new SDK pin: protocol 4
supports streaming, while Studio itself still declares unary descriptors.

## Why this exists

Skulk Video Studio is the showcase for the Skulk capability system: the
argument that a capability can be a genuinely full-featured application, not a
thin wrapper on an endpoint. v1 shipped a working render path. This analysis
asks what a full-featured MiniMax H3 studio would have that v1 does not, and
then answers the design questions that fall out of the answer.

Two framings matter and are easy to lose:

- **The register is an inventory, not a plan.** No entry argues that a gap
  should or should not be closed. Suggested implementations exist so a gap is
  legible and costable, not as advocacy. Do not add priority language to it.
- **The target is "easy to use, capable of very good results, no foot guns,
  nothing useful hidden."** That sentence is the owner's, and it is the tie
  breaker for every design question in `control-surface-design.md`.

## The documents

| Read this | When |
|---|---|
| **[`minimax-h3-gap-analysis.md`](minimax-h3-gap-analysis.md)** | Historical inventory of 80 stable gap IDs, evidence and possible implementations. Its partial closure table is not a complete current status report. |
| **[`h3-sampling-primer.md`](h3-sampling-primer.md)** | What the scheduler, sampler and sigma shift actually do, read out of the ComfyUI sources. Background for G10, G11, G13, G80 — and roughly the tooltip copy when those controls get built. |
| **[`h3-qualification-plan.md`](h3-qualification-plan.md)** | Historical hardware plan, closed in favor of exposing engine settings and learning each host's estimates. Committed CSVs contain Block 0 sessions; the plan's closure note also refers to Block 1. Neither source-reading nor fixture tests prove perceptual quality. |
| **[`control-surface-design.md`](control-surface-design.md)** | Where each knob should surface and why. Holds the tier model, the plan-as-graph reframing, the editable engine graph, and the **Decisions taken** section. Read this before designing any UI. |

## Conventions

- **Gap IDs are stable.** G1–G80 are allocated. New findings append as G81+;
  nothing is ever renumbered, because the IDs are referred to in commits,
  conversation and the other three documents.
- **Every entry names the repository the fix lands in.** Roughly half are in
  Skulk core — the card schema, `/v1/videos`, the ComfyUI graph binding — not
  in this repo. The Studio cannot expose a control Skulk does not carry.
- **The index table at the top of the register must stay in sync** with the
  entries. There is no test for this; check it by hand when adding one.
- **Verified non-gaps are load-bearing.** That section records things that
  look broken and are correct (no negative prompt, pinned denoise, the adapter
  step counts). Read it before "fixing" something obvious.

## Epistemic status — read this before acting on anything

The analysis is source-reading, not measurement. Claims fall into four classes
and they are not equally trustworthy:

1. **Verified in this codebase** — file and line cited, read directly. The
   defects (G65, G66, G76), the unwired companions (G19, G20), the pinned
   values (G10–G13, G71–G75), the missing parses (G25, G27). Trust these; they
   were read, not inferred.
2. **Verified in upstream sources** — the ComfyUI node signatures, the
   scheduler and sampler implementations, MiniMax's published token counts and
   limits, the SGLang request surface. Trust the facts; note that upstream
   moves and these were read at `@master`, not a pinned revision.
3. **Inferred but unmeasured** — that `beta` beats `simple` for ref2va (it is
   an assertion in a ComfyUI template), that distilled adapters are
   schedule-sensitive (reasoning from how distillation works), that the
   embeddings work through the `embedding:` prefix on our staged folder (the
   plumbing is there and the template says so, but no render has been run).
   **These are what the qualification plan is for.** Do not cite them as
   established.
4. **Design judgment** — everything in `control-surface-design.md`. Arguable
   by construction. The **Decisions taken** section records what has been
   settled with the owner; the rest is a recommendation.

Nothing here had been run on hardware when it was written. The two
constants the cost estimates then rested on (`SECONDS_PER_STEP`,
`STAGING_SECONDS`) have since been removed: the studio now learns each
host's speed from its own finished renders (`speed.py`), with only
hardware-independent terms built in (evaluations per step for each sampler,
and how a pass's cost grows with the canvas). The qualification plan closed
after Block 1 on 2026-09-23 in favour of exposing the engine's settings and
letting operators choose; it is kept as reference.

## Facts worth not rediscovering

Hard constraints that shape any plan built from this material:

- **Eight descriptor slots per manifest** (`Manifest.descriptors`,
  `max_length=8`). The Studio uses six: `video.takes` took a slot in U5 for
  keeping and deleting takes. Two remain, and at least four candidates want
  one (skills, fleet/lifecycle, upscale, shots), so some must share a
  descriptor with a verb discriminator the way `video.assets` and
  `video.takes` both do.
- **The manifest has its own 128 KiB bound** (`MAX_MANIFEST_BYTES`, canonical
  JSON), and the owner's `describe` reply for it must fit the 128 KiB control
  bound, which the publisher measures at build. Descriptors carry each
  contract's whole JSON schema, titles and descriptions included: about 69 KB
  of manifest and 72 KB of worst-case `describe`, checked with 16 KiB of room
  by `tests/test_engine_settings.py`. A reply to a call still travels in one
  64 KiB frame, which is why asset listings and take marks are bounded.
- **Four surface slots**; two used, one of which (`comfy`) is usually dead.
- **Studio descriptors are unary.** Protocol 4's authoring interface also
  supports server, client and bidirectional streaming. This child does not
  implement those modes; its long work is polled through durable-operation
  status. That is the application's choice, not a current SDK-wide limit.
- **Proxied surfaces are declared but withheld** until the proxy contract is
  qualified, so every surface is a link the browser must reach itself.
- **Eleven video cards, 29 to 52 GB each** (four MiniMax H3, seven LTX-2.5;
  see the [card table](../README.md#video-cards)). Most hosts hold one at a
  time, and each LTX workflow pack is its own card, so switching between H3's
  `t2va`/`fl2va` and `ref2va` cards, or between LTX packs, is an
  unplace/place cycle the Studio cannot perform (G42).
- **The engine runs with `--disable-all-custom-nodes`**, so the node universe
  is core ComfyUI plus the H3 extension. That is what makes an allow-list
  tractable for the editable engine graph, and the owner has said the flag is
  not firm.
- **`plan_render` is pure and network-free**, so re-resolving a plan as the
  operator edits is cheap. That is load-bearing for the plan-as-graph design.
- **`plan_digest` does not cover the whole request.** It hashes the resolved
  plan (every field but `plan_digest` and `canvas_from`) plus `prompt`,
  `references` and `lora_strength` (`planning.py:370-387`). An override that
  reaches `RenderPlan` is covered transitively; an overlay applied after
  `build_prompt` is not, and must be added to the digest input explicitly, or
  an operator can change the executed graph without changing what they
  approved. See **The approval guarantee** in `control-surface-design.md`.

## Open questions

Carried forward, with the owner's decisions of 2026-09-19/20 where they
exist:

1. **Descriptor budget.** Decided: no area gets a slot of its own by default;
   new areas share a descriptor behind a verb discriminator the way
   `video.assets` and `video.takes` do. Two of eight slots remain.
2. **ControlNet (G19).** Decided: wire it, in U6. Blocks 5 and 6 split it into
   the structural-control question and the masked-regeneration question,
   which have different preconditions — masked regeneration needs no
   preprocessor and is reachable today; structural control has canny, depth
   (Depth Anything 3) and pose (SDPose) sources in core ComfyUI at Skulk's
   pin, the last two with their own checkpoints.
3. **Hosted-path posture.** Decided: hosted 2K regeneration and hosted
   Context-IR are wanted, opt in, and U6 work. The footer promise "nothing
   leaves the fleet" was dropped. How visibly the boundary is drawn —
   setting, per-render confirmation, badge on any take that touched it — is
   still undecided.
4. **Music generation.** Skulk has no equivalent of `hub_generate_music`.
   Out of scope, a Skulk-side gap, or covered well enough by H3's own
   `non_diegetic_music`?
5. **Graph scope.** Settled in outline (the graph is the plan expanded) but
   the node clustering is not designed.

## Historical starting points

The initial analysis identified these starting points. They are preserved
as history, not instructions to redo work already delivered:

- **The qualification prompt set.** P1, P2 and P3 are now committed under
  `docs/qualification/prompts/`, with recorded digests. Do not rewrite them
  while interpreting existing measurements.
- **Provenance and alternatives on `RenderPlan`.** The precondition for the
  plan-as-graph design, a change to one contract and one pure function, no
  descriptor slot needed, and it improves the plan review screen the day it
  lands whether or not the graph is ever built.

The register's dependency map shows what else is unblocked. The ordering in
`control-surface-design.md` is a recommendation and explicitly not a schedule.

## Provenance

Sources read, with revisions, are listed in the register's **Sources read**
table. In summary: the MiniMax-H3 GitHub repo including all nine bundled
skills and the reproducible request scripts; the Hub repo's two prompt-writing
guides and license Q&A; ComfyUI's H3 workflow templates and the node sources
behind them; the SGLang H3 cookbook; and this repo, Skulk and the capability
SDK at the commits named there.
