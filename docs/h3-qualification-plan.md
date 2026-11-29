# H3 qualification plan

*Closed after Block 1 on 2026-09-23. The product exposes the engine's
settings with its own defaults and lets the operator choose, instead of
baking in winners measured on one machine; render estimates are learned per
host. Blocks 0 and 1 stand as recorded reference. The plan below is kept as
written.*

A box-time plan for the questions the gap register cannot answer by reading:
which scheduler and sampler suit H3 on our hardware (G10, G11), what the sigma
shifts are worth as a per-request control (G13), whether the Fun ControlNet
union earns its 2.3 GB (G19), and what reference fidelity costs (G12).

## How the blocks fit together

Each block is **independently runnable and independently useful**. Any subset
can run in one sitting and be combined with any other subset run later,
because every block begins and ends with the same anchor cell. If the two
anchor renders of a session disagree with each other, or with a previous
session's, something moved — driver, engine pin, weights, thermals — and that
session's results are not comparable until it is explained.

```
session = A0 · <any blocks, any order> · A0
results from different sessions combine iff their A0 renders agree
```

So blocks 1, 2 and 4 on one day and 3, 5 and 6 on another recombine cleanly,
provided both days' anchors match.

### A0 — the anchor cell

Fixed for the life of this plan. Changing it invalidates comparison across
sessions, so it is versioned: this is **A0-v1**.

| Factor | Value |
|---|---|
| Card | `Comfy-Org/MiniMax-H3-FL2VA-comfy-int8` |
| Mode | `t2va` |
| Prompt | P1 (below), verbatim |
| Canvas | 1344×768 |
| Length | 5 s (124 frames) |
| Adapter | `turbo_fl2v_8step` |
| Steps | 8 |
| Sampler / scheduler | `res_multistep` / `simple` |
| Shifts | video 12.0, audio 3.0 |
| Seed | 42 |

Record for every A0: total wall time, seconds per step, peak memory, the
output SHA-256, and the first-frame thumbnail. Byte-identical output across
sessions is the strong signal; perceptual equality is the weak one.

### The prompt set

Three prompts, fixed, chosen to span the failure modes the SGLang cookbook
uses for its own measurements (a quiet detailed scene, fast multi-subject
action, a moving close-up portrait) with H3's audio dimension added. Written
in the guide's structure so they exercise the real prompt shape, not a
one-liner.

- **P1 — quiet detail.** Static interior, shallow depth of field, slow focus
  pull, fine texture, ambient-only soundscape. Tests detail retention and
  whether late-step budget matters.
- **P2 — fast action.** Multi-subject, hard cut at ~2.5 s, large camera move,
  impact sounds and a music sting on the cut. Tests temporal coherence,
  cut handling and audio-visual sync.
- **P3 — dialogue portrait.** Single speaker, medium close-up, two `<d>`
  lines in English, slow push-in, room tone. Tests lip sync, identity
  stability and the audio branch specifically.

Write all three once, commit them to `docs/qualification/prompts/`, and never
edit them. A prompt change is a new plan version.

## Cost model, and the caveat on it

Estimates below use the only figures we have — `SECONDS_PER_STEP =
{"comfy-cuda": 23.0, "comfy-rocm": 150.0}` at 768×768 and
`STAGING_SECONDS = 180`, from `planning.py:30`. **Those constants are
themselves unvalidated (G56), and Block 0 exists to replace them.** Treat
every number here as an order of magnitude.

Scaling by pixel count on the CUDA lane:

| Canvas | Pixels | s/step | 4-step | 8-step | 20-step |
|---|---|---|---|---|---|
| 864×480 (draft, 0.41 MP) | 414,720 | ~16 | ~4 min | ~5 min | ~8.5 min |
| 1344×768 (full, 0.98 MP) | 1,032,192 | ~40 | ~6 min | ~8 min | ~16.5 min |

The per-step figures are the Studio estimator's constants (`planning.py:31-38`)
and run optimistic: the M2 battery measured 50 to 54 s per step at 1344×768
on the GB10, so full-canvas cells take about a quarter longer than the table
says. The per-step time also grows with clip length (27, 46 and 88 s at
768×768 for 4.46 s, 7.29 s and 12.25 s clips on the same host), which neither
the table nor the estimator models; keep the blocks at one clip length.

**Run the matrices at draft and confirm the winners at full.** A block's
ranking is a relative question; only the final two or three cells need the
trained canvas. This is also the first real use of G14, so the block doubles
as evidence for that gap.

On the ROCm lane the same matrix is roughly six times the wall time. Plan the
sweeps for CUDA and re-run only the confirmation cells on ROCm — cross-lane
agreement is its own finding.

## Block 0 — instrument first

Not a sweep. Before anything else, establish the measurement.

1. Run A0 five times in one ComfyUI process. Record per-render wall time.
2. **Does staging actually repeat?** `STAGING_SECONDS = 180` assumes the
   transformer, text encoder and VAEs are staged before every render. If they
   stay resident within a process, renders 2–5 will be much faster than
   render 1, and every estimate in the product is wrong in a knowable way.
3. Run A0 five times across five process restarts. The difference between the
   two sets is the true staging cost.
4. Record peak memory with and without the text encoder resident, so G72
   (`CLIPLoader.device="cpu"`) has a baseline to beat.

**Harness note (2026-09-23).** ComfyUI answers a prompt it has already run
in the same process from its node cache, so repeating A0 exactly measures
the cache, not staging. The warm renders draw seeds 43 to 47, which makes
them sample while the loaders stay cached. Both anchors are cold renders. See
[`qualification/README.md`](qualification/README.md).

**Output:** replacement values for `SECONDS_PER_STEP` and `STAGING_SECONDS`,
or the finding that the model is wrong in shape and needs a resident/cold
split. ~1.5 h.

## Block 1 — scheduler, full quality

**Question.** Does ComfyUI's advice ("`beta` or `normal` outperform `simple`
for reference-heavy prompts") hold here, and does it hold outside `ref2va`?

| Factor | Values |
|---|---|
| Scheduler | all 9: `simple`, `normal`, `sgm_uniform`, `beta`, `kl_optimal`, `linear_quadratic`, `karras`, `exponential`, `ddim_uniform` |
| Adapter | none (full quality) |
| Steps | 20 |
| Prompts | P1, P2, P3 |
| Everything else | A0 |

27 cells at draft ≈ **3.8 h**. Confirm the top two at full canvas: +2 cells.

**Read.** Rank by: prompt adherence, temporal coherence (flicker, drift),
audio-visual sync, and detail at the low-noise end. Expect `karras` and
`exponential` to underperform on a flow model; the live question is
`normal` vs `beta` vs `simple`.

## Block 2 — scheduler under distillation

**Question.** Is the schedule safe to expose when a turbo adapter is
selected, or does the adapter own it?

| Factor | Values |
|---|---|
| Scheduler | `simple`, `normal`, `beta`, `kl_optimal`, `linear_quadratic` |
| Adapter | `turbo_fl2v_8step` (8 steps), `turbo_fl2v_4step_768p` (4 steps, shift 6.0) |
| Prompts | P1, P2, P3 |

30 cells at draft ≈ **2.3 h**.

**Watch for one specific failure.** `beta_scheduler` de-duplicates repeated
timesteps (`samplers.py:704`), so at 4 steps it can return fewer sigmas than
requested. Record the actual sigma list per cell, not just the output.

**Read.** If any non-default scheduler degrades a distilled render sharply,
the answer to "expose scheduler?" is "yes for full quality, adapter-pinned for
distilled" and G11/G21 should carry a card field for it.

## Block 3 — sampler

**Question.** Is `res_multistep` the right default, and what does a 2-eval
sampler buy for its doubled cost?

| Factor | Values |
|---|---|
| Sampler | `res_multistep`, `euler`, `dpmpp_2m`, `dpmpp_3m_sde`, `ipndm`, `deis`, `heun` (2 evals), `dpmpp_2s_ancestral` (2 evals, stochastic) |
| Steps | 20, no adapter |
| Scheduler | the Block 1 winner, else `simple` |
| Prompts | P1, P2, P3 |

24 cells at draft, the two 2-eval samplers costing double ≈ **3.9 h**.

**Read.** Record wall time per cell alongside quality — the deliverable is a
quality-per-minute ranking, not a quality ranking. Note reproducibility:
re-run the stochastic cell with the same seed and record whether the output
digest matches.

## Block 4 — sigma shift

**Question.** Is a per-request shift (G13) a useful control or a footgun, and
is the card's 12.0/3.0 right for our canvases?

| Factor | Values |
|---|---|
| `video_shift` | 6, 9, 12, 16 |
| `audio_shift` | 2, 3, 5 |
| Adapter | `turbo_fl2v_8step` (keeps cells cheap) |
| Prompts | P1, P3 (P3 carries the audio question) |

24 cells at draft ≈ **2 h**.

**Remember the coupling.** `audio_scale = video_shift / audio_shift`
(`model_sampling.py:354`) — the audio latent rides the video schedule scaled
by that ratio. Cells that hold the ratio constant while moving both values
are the interesting ones, so record the ratio as a derived column.

## Block 5 — Fun ControlNet, structural

**Question.** Does the 2.3 GB patch produce usable structural control, and
with which control signal?

**Precondition.** The node consumes a *control video*; it does not make one.
At Skulk's ComfyUI pin (v0.35.0) core ships three preprocessors that work
under `--disable-all-custom-nodes`: `Canny` (`low_threshold`/`high_threshold`,
no weights), Depth Anything 3 (`LoadDA3Model` and `DA3Inference`, its own
checkpoint) and SDPose (`SDPoseKeypointExtractor` and `SDPoseDrawKeypoints`,
its own checkpoint). The wider `comfyui_controlnet_aux` pack stays out.
Whether the DA3 and SDPose outputs are what the union was trained on is
itself a Block 5 question. Generate the control videos outside ComfyUI if
easier; the node only needs frames.

| Factor | Values |
|---|---|
| `strength` | 0.4, 0.7, 1.0 |
| `start_percent`/`end_percent` | 0–1 (full), 0–0.5 (early only), 0.2–0.8 (middle) |
| Control source | canny edges, a depth sequence (DA3) and a pose sequence (SDPose), all from one real clip; a synthetic moving-shape sequence |
| Steps | 20, no adapter |

36 cells at draft ≈ **5 h**, plus control-video preparation and the two
preprocessor checkpoints.

**Read.** Three outcomes, all useful: the patch tracks structure (ship it),
the patch is inert or corrupting on the int8 repack (drop the companion from
both cards and reclaim the space), or it works but only in a narrow strength
window (ship it with the window baked into the card).

## Block 6 — Fun ControlNet, masked regeneration

**Question.** Does the mask path work, and is "fix this region of that take"
a real capability?

`MiniMaxH3FunControlNetApply` with a `mask` (1 marks what to regenerate) and
an optional `source_video` behind it. No preprocessor needed, so this block is
reachable today regardless of the custom-node question.

| Factor | Values |
|---|---|
| Mask | small static region; large static region; a region that moves across the clip |
| `source_video` | present (regenerate inside an existing take) / absent (generate into an empty region) |
| `strength` | 1.0 fixed for this block |
| Prompts | P1, P3 |

12 cells at draft ≈ **1.7 h** (3 masks × 2 source-video states × 2 prompts,
with strength held at 1.0). Use a previous A0 render as the `source_video`
so "keep everything but this" is literally what is being tested.

**Read.** Does the unmasked region come back unchanged? That is the whole
question — if the untouched area drifts, this is not inpainting and the
feature is not what it looks like. Measure it: SSIM between the source and the
result outside the mask.

## Block 7 — reference fidelity

**Question.** What does `ref_image_size: "max"` cost and buy (G12)?

| Factor | Values |
|---|---|
| `ref_image_size` | `match`, `max` |
| Mode | `ref2va` (needs the Ref2VA card resident — see G42; schedule this block adjacent to other ref2va work) |
| Reference | one face image; one face image plus one clip |
| Prompts | P3 and a ref-specific variant |

8 cells at draft ≈ **1.2 h** plus the partition swap.

**Read.** Identity fidelity against the reference, and wall-time delta. The
node's own claim is "several times slower"; if it is less than that here, the
control is worth a default reconsideration.

## Totals

| Block | Cells | Draft hours (CUDA) |
|---|---|---|
| 0 instrument | 10 | 1.5 |
| 1 scheduler, full | 27 | 3.8 |
| 2 scheduler, distilled | 30 | 2.3 |
| 3 sampler | 24 | 3.9 |
| 4 sigma shift | 24 | 2.0 |
| 5 ControlNet structural | 36 | 5.0 |
| 6 ControlNet masked | 12 | 1.7 |
| 7 reference fidelity | 8 | 1.2 |
| **total** | **171** | **~21.4** |

Plus anchors (2 per session) and ~10 full-canvas confirmation cells (~3 h).
Call it three working days of box time on the CUDA lane if run as one
campaign, and materially less if Block 0 shows staging does not repeat.

## Recording

The harness is `tools/qualify.py`, and the fixed prompts and the records live
in [`qualification/`](qualification/README.md).

One row per cell in a CSV committed beside this plan: block, cell id, every
factor, wall time, seconds per step, peak memory, output SHA-256, thumbnail
path, and a free-text observation. Keep the clips — a ranking nobody can
re-examine is an opinion.

The anchor renders go in their own table with the session id, so the
recombination rule above can be checked mechanically rather than remembered.
