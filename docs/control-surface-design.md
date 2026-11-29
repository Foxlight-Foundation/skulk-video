# Control surface design

How the knobs in the gap register should reach an operator: which are visible,
which are one click away, which sit behind a door, and which should not exist
in the product at all.

Written as a recommendation, not a menu. The goal it serves: **easy to use,
capable of very good results, no foot guns, nothing useful hidden.**

## First, what actually drives quality

Worth stating plainly, because it determines where the design should spend
its attention. For MiniMax H3, in descending order of effect on the result:

1. **The structure of the prompt.** Not its length or its adjectives — its
   *shape*. Shot-by-shot description on a timeline, a soundscape section, a
   music section, alignment instructions for keyframes. This is why MiniMax
   built H3-Context-IR and why they say it is "critical to the quality of the
   final output". It dwarfs everything below it.
2. **What you condition on.** A first frame, a last frame, a reference face,
   a reference clip, a voice. Conditioning is how you get the thing you
   actually pictured rather than a plausible neighbour.
3. **Step count and adapter.** A 4-step turbo render and a 20-step full render
   are visibly different animals. This is the quality/time dial and it is the
   one real trade.
4. **Canvas.** Bigger costs more and the model was trained at a 768 short
   edge; going under it is cheap iteration, not a quality setting.
5. **Scheduler, sampler, sigma shift.** Real, measurable, second-order. Worth
   maybe a 5–15% quality difference in the right regime and a total failure in
   the wrong one.

So the surface should put its weight on 1 and 2, make 3 a single honest
control, treat 4 as iteration speed, and put 5 behind a labelled door rather
than a locked one.

## What makes something a foot gun

Not complexity. A control is dangerous when one or more of these is true:

- **The failure is silent.** Output is worse and nothing says which knob did
  it.
- **The failure is distant from the cause.** You change the scheduler, the
  clip comes out as mush, and you blame the prompt.
- **It interacts invisibly.** Scheduler is safe at 20 steps and destructive
  at 4, and nothing in the UI knows the difference.
- **Most of the space is wrong.** 45 samplers, of which perhaps five suit
  this model.
- **Cost is hidden.** A two-evaluation sampler silently doubles render time
  while the step count on screen stays the same.

And the converse: a control is a *useful tool* when it names something the
operator already wants ("keep this face", "make it wider", "try it cheap"),
its effect is attributable, and the bad region is fenced off.

So the rule is not "simple versus advanced". It is:

> **Expose intent, not mechanism. Where a mechanism has to be exposed, fence
> the known-bad region, show the cost at the point of choice, and name the
> effect in the operator's language.**

Six consequences, which are the whole design:

1. **Replace mechanism with intent wherever a validated bundle exists.**
2. **Delete the known-bad rather than hiding it.** Absent is honest; buried is
   a trap with extra steps.
3. **Show cost where the choice is made**, not after the render.
4. **Pin with a reason, don't hide.** A control that is unsafe in the current
   regime shows as pinned with the reason, which teaches.
5. **Mark validated versus experimental.** Anything outside the qualification
   set says so, in the plan.
6. **Make every change reversible and attributable.** One-click reset to the
   preset; one-click "what changed since the take that worked".

## The three tiers

### Tier 0 — the shot

Always visible, no explanation required, every render has them.

Prompt · references · length · frame · audio on/off · takes · seed.

These are already the compose surface and they are roughly right. What is
missing at this tier is conditioning depth (G31 dialogue, timed keyframes as a
timeline rather than a list) and the frame control honouring the card (G15,
G16, G27).

### Tier 1 — one control for quality

**This is the most important recommendation in this document.**

*Landed since this was written: Studio PR #26 shipped the Draft / Standard /
Best control described here (register G22, Closed-since table). The paragraphs
below describe the state that motivated it.*

*Revised 2026-09-23: the presets are starting points, not quality verdicts.
They read what they are, `Turbo 4`, `Turbo 8` and `Full 20` (the card's
step-distilled adapters fewest steps first, then its full schedule), the way
the engine's own H3 templates start from the turbo adapter, and every value
behind them is the engine's default and can be changed in the engine tier.
Their time estimates are learned from the host's own renders rather than
from figures measured elsewhere. The table below is the original proposal.*

Today the UI offers `steps` and nothing else, and the planner silently picks
the fewest-step adapter. Setting steps by hand *drops the adapter entirely*
with no indication (G22). That is a live foot gun in shipped code: the
operator nudges a number and quietly changes which weights are running.

Replace it with one control — **Draft / Standard / Best** — where each option
is a validated bundle of adapter, steps, scheduler, sampler and canvas, with
its time estimate on the control:

| | Adapter | Steps | Canvas | For |
|---|---|---|---|---|
| **Draft** | 4-step turbo | 4 | 0.4 MP | trying an idea — minutes, not tens of minutes |
| **Standard** | 8-step turbo | 8 | 0.98 MP | the default |
| **Best** | none | 20 | 0.98 MP | the take you are going to keep |

The exact contents come from the qualification plan; until it runs, Draft and
Standard are today's turbo adapters and Best is the full step schedule.

One control absorbs five knobs, removes the silent-adapter-drop, makes the
quality/time trade the single thing it actually is, and gives the advanced
tier something to unfold *from* rather than a blank wall of parameters.

Also at Tier 1:

- **Look** — the ten style embeddings (G20) as a chip row with previews. Safe
  by construction: they are prompt tokens, they compose, and the worst case is
  a stylistic miss you can see. Currently invisible.
- **Seed** — lock, reroll, sweep. Already present and well done.

### Tier 2 — Tune

One click from the shot. These are what you reach for when a render is *nearly*
right, which is the state an operator is in most of the time.

- **Reference fidelity** (G12) — `match` / `max`, shown only in ref2va, with
  the cost delta on the control ("~3× slower, stronger likeness").
- **Motion / structure** (G13, the sigma shift) — *not* exposed as a float
  from 0.01 to 100. Expose four or five stops named for their effect
  (roughly: holds the composition ↔ reorganises freely), with the audio ratio
  pinned unless unfolded, because the two shifts are one schedule and a ratio.
- **Timed anchors** (G18, G67, G68, G69) — keyframes, audio anchors and clip
  anchors on one timeline against the clip length, rather than a list of
  seconds.
- **Dialogue** (G31) — the structured speaker/language/line strip. This is a
  Tier 2 *authoring* surface, not a parameter.
- **Delivery** (G73, G74) — container, codec, quality, HDR. Low-risk,
  post-render, and currently fixed at the least ambitious setting available.

### Tier 3 — Engine

Behind a disclosure, unfolded from the Quality preset so it always opens
pre-filled with something that works.

Sampler · scheduler · exact steps · exact shifts · exact canvas · adapter and
strength · ControlNet strength and window.

Rules for this tier (revised 2026-09-23 by Tom's decision: the studio
exposes the settings the way ComfyUI does, starting from the engine's
defaults and letting the operator change them, rather than pre-baking
choices from one machine's measurements):

- Each entry carries a one-line "what this does" hint.
- **The engine's own lists.** Every sampler and schedule the engine accepts,
  as the fleet publishes them for the card (`GET /v1/models`), with the
  engine's defaults (`res_multistep`, `simple`). The studio adds no
  curation or recommendation; a setting the engine does not list is refused
  at plan time with the reason.
- **Shifts are plain numbers**, blank by default. A blank shift shows the
  value the render will use and where it comes from (the adapter's own, the
  card's trained value, or the model's built-in), and the plan and the graph's
  engine chain say the same.
- **Reference sizing** (`match` or `max`) appears only on a reference render.
- **Nothing is pinned under a distilled adapter**; the operator may change the
  schedule with any adapter, as in ComfyUI.
- Cost: evaluations per step for multi-pass samplers, and a time estimate
  learned from each host's own renders, come in the next iteration (B3.2).
- One-click **reset to preset**, always.

### Not in the product

Not hidden — absent, because offering them would be a lie about what works:

- `dpm_fast`, `dpm_adaptive` — they take a sigma *range*, not the sigma list,
  and choose their own step count. Render time becomes unpredictable, which
  breaks estimates, plan digests and the queue.
- Every `*_cfg_pp` sampler variant, and `cfgpp_ud10_ab`, which is one without
  the suffix — there is no CFG branch on distilled H3.
- CFG scale, negative prompt — same reason.
- `denoise` below 1.0 — needs an input latent we do not have; H3's
  video-to-video is Ref2VA with a video reference.

### Not per-render at all

These are node facts, not shot facts. They belong in Settings or in the
fleet/lifecycle surface (G40–G43, G78), never in compose:

`weight_dtype` (G71) · text-encoder device (G72) · ComfyUI memory policy
(G75) · refine model and its token and temperature settings (G76, G77) ·
API URL, retention, timeouts.

## Two things this app already has that most do not

Both are load-bearing for "capable without dangerous", and both are cheap to
build on.

**The plan is a teaching surface.** The Studio already resolves a full plan
with a digest before every render — model, mode, canvas, frames, steps,
adapter, strength, seed, lane, host, estimate, warnings. Almost nothing else
in this space shows you the complete resolved state *before* you spend the
GPU. Put everything there, including the values the operator did not set and
where each came from (`canvas_from` already does this for one field). Then an
advanced control is never a mystery: whatever you touch, the plan says what it
became.

**Plan diffing makes failure attributable.** `diff.ts` already word-diffs
prompts for the refine review. Extend it to plans and offer, on any
disappointing take, "compare with the take that worked". That turns "I changed
something and now it's worse" — the core anxiety that makes people avoid
advanced controls — into a two-column list. A control you can undo and
attribute is not a foot gun.

## The expanded form: the plan as the graph

The tiers above are three zoom levels on one thing. There is a fourth, and it
is what graph mode should be.

**A plan is a resolution.** `plan_render` takes a sparse request — most of
whose fields are `None` — and decides everything the render needs: mode,
card, length, frame count, canvas, steps, adapter, adapter strength, seed,
lane, host, estimate. Every one of those is a decision with a source. Today
the operator sees the *answers* and not the *decisions*, and can override
almost none of them.

Graph mode should be that resolution, drawn, with every decision inspectable
and overridable in place:

> **The graph is not a workflow you assemble. It is your intent, expanded into
> the decisions it implies, with each one open to being taken back.**

That is a different product from ComfyUI and deliberately so. You never face a
blank canvas; you face your own shot, explained. The graph exists at all
because it can show you something a form cannot: what was decided for you,
why, what else it could have been, and what changes downstream if you take it
over.

### The data model is already shaped for this

`RenderRequest` is already an intent-plus-overrides document and nobody has
said so out loud. Look at the field types: `seconds: int | None`,
`steps: int | None`, `lora: str | None`, `seed: int | None`, `size` and
`aspect_ratio` both optional. **Every `None` means "you decide"; every value
means "I have taken this one over."** That is a pin set. The graph would make
it visible and complete rather than inventing a new mechanism.

Four things are missing:

1. **Provenance on every plan field.** `RenderPlan.canvas_from` already does
   this for exactly one field — `size | aspect_ratio | keyframe | card`. Every
   field needs it: pinned by the operator, carried by the preset, declared by
   the card, declared by the adapter, observed from the fleet, or a built-in
   default. Without provenance the graph can draw values but not decisions.
2. **Alternatives.** To offer "what else could this be", the plan has to carry
   the option set: the card's aspect ratios (parsed and unused today, G27),
   its adapters, its embeddings (unprojected, G20), the curated scheduler and
   sampler lists, the valid canvases under the pixel budget.
3. **Pinnable fields for the engine tier.** Scheduler, sampler, the shifts and
   reference fidelity are not on the request at all (G10–G13), so they cannot
   be pinned even in principle.
4. **Live re-resolution.** `plan_render` is pure and network-free by
   construction — its docstring says so. Changing one pin re-runs it and the
   ripple is the interesting part: *pin 4:3 and the canvas becomes 1024×768,
   the frame count holds, the estimate drops from 16 minutes to 13* (today
   21:9 collapses to the same 1344×768 as 16:9 under the pixel budget, G15,
   so that pin shows no ripple until G15 is fixed). Showing that ripple is
   most of the educational value. `composer.review()` runs only from the Plan
   button today; it already carries the revision guard that discards a plan
   reviewed against an older edit, so re-planning on edit is a debounce away,
   not new machinery.

### The approval guarantee, and what it does not cover on its own

`plan_digest` is a SHA-256 over the resolved plan (minus `plan_digest`,
`canvas_from` and `warnings`, which explain how the plan was reached rather
than what it is) plus an **explicit whitelist** of request fields: `prompt`
and `references` (`planning.py`, the `reviewed` dict; the strength binds as
the plan's effective `adapter_strength`, which is what the submission
sends). It is not a hash of the request. That distinction decides how far
the guarantee reaches:

- **A pin that changes the resolved plan is covered transitively.** Every
  field an operator can set today — `seconds`, `mode`, `model`, `size`,
  `aspect_ratio`, `steps`, `lora`, `seed`, `audio` — surfaces on `RenderPlan`,
  so pinning one changes the plan and therefore the digest. For these, the
  review-then-start contract already works and needs nothing.
- **A pin that does not reach the plan is invisible to the digest.** Graph
  overrides are the clearest case: they are applied after `build_prompt`,
  change what ComfyUI executes, and never touch `RenderPlan`. Adding
  `graph_overrides` to the request and stopping there would let an override
  change the executed graph while the approved digest stayed identical. That
  would be a hole in the approval contract, not an extension of it.

So the design has an obligation, and the code already names the category it
falls into — the whitelist comment reads "the request facts the submission
carries that the plan does not repeat." **Every new pinnable field must either
be projected onto `RenderPlan` or added to that whitelist, and graph overrides
must be hashed explicitly**, whether as the overlay itself or as the final
graph. Projecting onto the plan is the better default where the value is a
reviewable fact; hashing the overlay is right for the graph, where the plan
should not grow a copy of every node input.

### Design discipline, or it becomes a form drawn badly

A node per plan field is fifteen boxes in a row. That is a worse form, not a
graph. The graph earns its existence only where there is genuine topology —
things that flow, fan out, or are shared.

- **Decisions cluster into few nodes** (sources, prompt, model, sampling,
  output), each holding its own decisions with their provenance. The edges
  carry what actually flows between them: media, prompt, model, latent.
- **The engine graph nests inside the model node, and it is editable.**
  Skulk's `build_prompt` is pure and deterministic and produces the real
  ComfyUI chain (G39; its node count depends on mode, adapter and references). Expand it inside the model node and let
  the operator change it. An earlier draft of this document argued for
  read-only on the grounds that editing the node graph is how you become
  ComfyUI; that argument proves too much. Authoring a graph from a blank
  canvas is the ComfyUI experience. Changing one input on a generated graph
  that already works is the same "unfold the preset and change one thing"
  pattern this whole document is built on, applied one level deeper. A plan
  you cannot tweak takes the operator's agency, and the same reasoning that
  would lock the graph would lock the sampler dropdown. See **Editing the
  engine graph** below for how it stays safe.
- **Conflicting pins surface as conflicts.** Pin `beta` as the scheduler and
  Draft quality at four steps, and the resolver refuses with the reason and
  the two ways out. This is "pin with a reason" from the tiers above, doing
  its real job.
- **A sweep is a decision that takes several values.** In graph form that is a
  node that fans out, which is the branching of G38 arriving through the front
  door. It generalises the takes counter: today a sweep can only vary the
  seed; the same mechanism gives you the same shot at three shifts, or through
  two adapters, side by side. That is also the comparison view (G53) — the
  fan-out has somewhere to land.

### Editing the engine graph

The graph Skulk builds is not a suggestion — it is the exact API-format prompt
ComfyUI will execute. Making it editable is therefore a contract question, not
a UI question, and it has a clean answer.

**Overrides are pins, one level deeper.** Skulk keeps building the skeleton
from the card and the request, deterministically, as it does today. The
request grows a bounded, typed overlay:

```
graph_overrides: tuple[GraphOverride, ...]   # {node_id, input, value}
```

applied after `build_prompt` and before submission, with every entry checked
against the graph that was actually built: the node exists, the input exists
on that node's class, the value is the right type and inside the node's
declared range. A pin on `sampling.scheduler` and a pin on
`graph["scheduler"].inputs.scheduler` are the same kind of object; the second
is simply addressed more precisely.

Three properties fall out of putting the overlay in the request rather than
beside it:

- **The approval contract holds, once the overlay is hashed.** `plan_digest`
  covers the resolved plan plus a whitelist of request fields, not the request
  itself, and an overlay applied after `build_prompt` reaches neither — so the
  overlay must be added to the digest input explicitly. Do that and `start`
  still refuses anything that drifted; skip it and an operator can change the
  executed graph without changing what they approved. See **The approval
  guarantee** above.
- **Attribution still works.** The overlay is small and structured, so plan
  diffing (above) shows "this take changed `scheduler.scheduler` from `simple`
  to `beta`" rather than shrugging.
- **Reset is always available.** An overlay entry can be dropped; the derived
  value comes back. The graph shows as *derived plus N overrides*, never as an
  opaque blob.

**Structural edits are a second phase, and need invariants rather than
prohibition.** Inserting or removing nodes is genuinely riskier than changing
an input: remove `SaveVideo` and there is no output; insert a loader pointing
anywhere on disk and the sandbox is gone. The answer is a small set of
invariants Skulk enforces on the final graph whatever the operator did:

- it terminates in a `SaveVideo` writing to the command's output subdirectory;
- every loader input resolves inside the node's video input directory;
- every node type is in an allow-list;
- node count and graph depth are bounded.

Note what makes the allow-list tractable: the engine launches with
`--disable-all-custom-nodes`, so the node universe is core ComfyUI plus the
H3 extension — a known, pinned set. That also turns the custom-node question
from a binary into a dial: if the flag ever relaxes, the allow-list is a
better control point than the flag was, because it admits specific reviewed
nodes rather than everything on the machine.

**Two contracts, stated plainly.** Beyond the overlay there will always be a
power user who wants a node we never anticipated. Rather than pretend the
product can bound every case, offer two modes and be honest about which one
is running:

| | Validated | Free |
|---|---|---|
| Graph | derived, plus schema-checked overrides | imported wholesale |
| Estimate | meaningful | none offered |
| Plan digest | binds the whole resolution | binds the graph bytes only |
| Invariants | enforced | output and path invariants only |
| Marked in the record | — | yes, on every take |

Free mode does not remove the door; it removes the safety rail and says so.
That is what respecting agency looks like — the app declines to pretend it
knows what will happen, rather than declining to let it happen.

**Invalid graphs cost a round trip, not a render.** ComfyUI validates on
`POST /prompt` and returns per-node errors before executing anything; Skulk
already parses them (`_node_error_summary`, `comfy/server.py:379`) into
`ComfyUI rejected the graph: …`. So the failure mode for a bad edit is a fast,
specific rejection naming the node and the input — surface it on the plan, not
on the render.

### Presets, skills and pins are one mechanism

This is what makes the whole design cohere rather than being three systems:

- A **Quality preset** is a named pin set. Draft, Standard and Best are three
  bundles of (adapter, steps, scheduler, sampler, canvas).
- A **skill** can ship pins as well as prompt discipline. "The papercraft look"
  is a prompt structure *and* a set of decisions — which is a far stronger
  notion of a preset than a template, and it is what the upstream style skills
  are reaching for when they specify model choice and resolution alongside the
  storyboard.
- A **graph override** is a pin the operator set by hand.

Same mechanism at three zoom levels: pick a preset, unfold it in Tune, expand
it fully in the graph. Nothing is a special case, and a user who learns the
graph has learned what the preset was doing all along.

### What this replaces

This reframing subsumes several register entries rather than adding to them.
G35 should be read as *this*, not as "make the five fixed nodes draggable":

| Entry | Becomes |
|---|---|
| G35 graph is a fixed diagram | the plan, expanded and overridable |
| G36 canvas affordances wired to nothing | the palette adds decision and fan-out nodes |
| G37 no graph document | the request-plus-pins *is* the document |
| G38 no branching | fan-out on any decision |
| G39 cannot show the engine graph | nested inside the model node, editable through a validated overlay |
| G53 no comparison view | where a fan-out lands |
| G22 no adapter picker | one decision among many, with alternatives |

The precondition for all of it is small and dull: **provenance and
alternatives on every plan field.** That is a `RenderPlan` change plus a
`plan_render` change, it needs no new descriptor slot, and it is independently
useful the day it lands because the plan review screen gets better whether or
not the graph is ever built.

## Decisions taken

Resolved design questions, recorded so they are not relitigated. One rule
settles both of the ones raised so far, and they were deliberately answered
together.

**An override is a delta against the preset, never a replacement for it.**

There is no "customised" state. A shot that has been overridden still has a
preset selected — Draft, Standard, Best, or whatever a skill supplies — and
the overrides read as deltas against it, at every level:

- A **Tier 2 or Tier 3 pin** shows as a delta on the Quality preset. The
  preset control keeps its selection and marks that it has been departed from.
- An **engine-graph override** shows in compose as one quiet chip — "3 engine
  overrides" — that links through to the graph. Enough that you cannot forget
  they are there; not so much that the simple path grows a parameter list.
- **Reset to preset** clears the deltas at whatever level it is invoked:
  per-field, per-node, per-tier, or all of them.

The cost of this is accepted deliberately: **the UI carries a diff
everywhere, not just a state.** Every surface that shows a resolved value has
to know whether it was derived or departed from, and by how much. That is more
work than a boolean "modified" flag, and it is what makes "reset to preset"
mean something precise, keeps the preset legible after it has been departed
from, and gives plan diffing something structured to compare. It is the same
information the graph needs for provenance, so it is paid for once.

## Every knob, placed

| Knob | Gap | Tier | Default | Note |
|---|---|---|---|---|
| Prompt, references, length, frame, audio, takes, seed | — | 0 | — | present today |
| Dialogue strip | G31 | 2 | — | authoring, not a parameter |
| Timed anchors (image / audio / clip) | G18, G67–G69 | 2 | — | one timeline |
| Quality preset | G14, G22 | 1 | Standard | landed (Studio PR #26); absorbs adapter and steps today, scheduler, sampler and canvas later |
| Style embeddings | G20 | 1 | none | safe by construction |
| Reference fidelity | G12 | 2 | `match` | show the cost delta |
| Motion / structure (shift) | G13 | 2 | card value | named stops, audio ratio pinned |
| Delivery: container, codec, quality, HDR | G73, G74 | 2 | mp4 / h264 / default / SDR | |
| Keep this take | G30 | 2 | off | landed (Studio PR #27) |
| Sampler | G11 | 3 | `res_multistep` | curated six; evals/step shown |
| Scheduler | G10 | 3 | per Block 1 | curated five; pinned under distillation |
| Exact steps, shifts, canvas, adapter, strength | G13, G14, G22 | 3 | from preset | steps, canvas (trained, draft, exact), adapter and strength landed as deltas on the preset; shifts wait on Block 3 |
| ControlNet strength and window | G19 | 3 | — | gated on Block 5 |
| Masked regeneration | G19 | 2 | — | an *action* on a take, not a parameter |
| 2K upscale | G28 | 2 | off | an action, with the off-fleet boundary named |
| Skill selection | G1–G3 | 1 | built-in | selects the prompt discipline |
| `weight_dtype`, encoder device, memory policy | G71, G72, G75 | Settings | — | node facts |
| Refine model, temperature, token cap | G76, G77 | Settings | — | node facts |
| `dpm_fast`, `dpm_adaptive`, `*_cfg_pp`, `cfgpp_ud10_ab`, CFG, negative prompt, denoise | — | **absent** | — | known-inapplicable |

## The order this implies

Not a schedule, just what depends on what:

1. **Quality preset** (G14 + G22). Landed in Studio PR #26: the foot gun is
   gone and Tier 3 has the thing it unfolds from. The canvas half of G14
   landed with the Tier 3 disclosure: a draft canvas and an exact one.
2. **Plan completeness and plan diffing.** The safety net that makes
   everything after it safe to expose.
3. **Style embeddings** (G20) and **frame honesty** (G15, G16, G27). Visible
   capability, no new mechanism.
4. **Qualification Blocks 0–3.** Turns the preset contents and the curated
   lists from guesses into measurements.
5. **Tier 3 disclosure**, filled from step 4. The half the render request
   already carried (exact steps, the canvas including a draft edge below the
   trained one, the adapter and its strength) landed ahead of the
   qualification as deltas on the preset; the sampler, scheduler and shifts
   join it once Blocks 1 to 3 have measured them.
6. **Tier 2 authoring** — dialogue, anchors, fidelity, motion.
7. **ControlNet and masked regeneration**, gated on Blocks 5 and 6.
