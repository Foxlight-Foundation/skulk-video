# What the sampling knobs actually do

Background for G10, G11, G13 and G80 in the gap register: what a scheduler is,
what a sampler is, what the sigma shifts do, and which of them are safe to put
in front of an operator. Written from the ComfyUI sources we run against
(`comfy/samplers.py`, `comfy/model_sampling.py`, `comfy/k_diffusion/sampling.py`,
`comfy_extras/nodes_minimax_h3.py` at `comfyanonymous/ComfyUI@master`), not
from folklore.

## The shape of one render

H3 is a **flow-matching** model. `MiniMaxH3SigmaShift` installs
`ModelSamplingAV`, which subclasses `ModelSamplingDiscreteFlow`
(`comfy/model_sampling.py:338`). Generation is the numerical solution of an
ordinary differential equation: start at pure noise (sigma 1), integrate down
to clean (sigma 0), calling the 33B transformer once or twice per step.

Three separable choices govern that integration:

| Choice | Question it answers | Our value |
|---|---|---|
| **Scheduler** | Which noise levels do we stop at? | `simple`, always |
| **Sampler** | How do we move from one stop to the next? | `res_multistep`, always |
| **Shift** | How is the whole ladder warped? | card/adapter only, never per request |

Step count is the fourth and the only one we expose.

Because the released checkpoints are **CFG-distilled**, there is no negative
branch: one model evaluation per sampler evaluation, not two. So cost is
exactly (evaluations per step × steps), and anything in the sampler list with
`cfg_pp` in its name, plus `cfgpp_ud10_ab`, is inapplicable to us.

## Shift: the ladder's warp

`time_snr_shift(shift, t) = shift·t / (1 + (shift−1)·t)`
(`comfy/model_sampling.py:289`). It takes a uniform position along the
schedule and bends it toward high noise. Our cards set `video_shift = 12.0`:

| Uniform position | sigma at shift 1 | at shift 3 | at shift 12 |
|---|---|---|---|
| 0.10 | 0.100 | 0.250 | **0.571** |
| 0.25 | 0.250 | 0.500 | **0.800** |
| 0.50 | 0.500 | 0.750 | **0.923** |
| 0.75 | 0.750 | 0.900 | **0.973** |

At shift 12 the render spends most of its budget at high noise, where layout,
motion and camera are decided, and comparatively little on the low-noise end
where texture is. That is the right bias for 768p video and the wrong one for
a still. It is also why the number is so much larger than the 3–6 typical of
image models.

**Audio gets its own shift** because `ModelSamplingAV` carries the audio latent
on the *video* schedule, scaled: `audio_scale = shift / audio_shift`
(`model_sampling.py:354`). With 12 and 3 the audio target is scaled by 4. The
two shifts are not independent dials on two schedules; they are one schedule
and a ratio. Worth knowing before exposing them separately.

## Scheduler: where the steps land

Nine are available (`comfy.samplers.SCHEDULER_HANDLERS`). What each does, from
the implementations:

| Scheduler | What it does | Notes for H3 |
|---|---|---|
| **`simple`** *(ours)* | Indexes the model's precomputed 1000-entry sigma table at evenly spaced integer indices, then appends 0 (`samplers.py:645`). | Uniform in shifted-timestep space. The integer truncation gets coarse at low step counts. |
| **`normal`** | `linspace` over the same space, but exact rather than index-truncated, with proper endpoint handling (`samplers.py:671`). | Effectively `simple` without the rounding. The likelier of ComfyUI's two recommendations to be a straight improvement. |
| **`sgm_uniform`** | `normal` with the final point dropped instead of appended. | Matters mainly at very low step counts. |
| **`beta`** | Beta-distribution quantiles, α = β = 0.6 (`samplers.py:696`) — a U-shaped density, so **more steps at both ends** and fewer in the middle. | Front-loads composition *and* back-loads detail. Plausibly why ComfyUI recommends it for reference-heavy prompts: identity lives in the late steps. **Hazard:** it de-duplicates repeated timesteps, so at 4 steps it can return *fewer* sigmas than asked. |
| **`kl_optimal`** | `tan`/`atan` interpolation between `atan(σ_max)` and `atan(σ_min)` (`samplers.py:732`). | Designed for good results at low step counts — the regime our turbo adapters live in. |
| **`linear_quadratic`** | Linear for the first half, quadratic after (`samplers.py:711`), taken from Mochi. | Comes from a **video** model, so it is at least aimed at this problem. |
| **`karras`** | Karras et al. rho-curve spacing. | Built for EDM-style noise schedules; on flow models it is frequently a poor fit. |
| **`exponential`** | Geometric spacing in sigma. | Aggressively back-loaded. |
| **`ddim_uniform`** | Uniform over DDIM timesteps. | Legacy shape; kept for compatibility. |

The ComfyUI R2V template's own note — "`beta` or `normal` scheduler tends to
outperform `simple` for reference-heavy prompts like this one" — is consistent
with the implementations, but it is an assertion in a template, not a measured
result. Block 1 of the qualification plan exists to settle it on our hardware.

## Sampler: how it moves between stops

42 names in `KSAMPLER_NAMES`, 45 in `SAMPLER_NAMES` (the list `KSamplerSelect`
offers; it adds `ddim`, `uni_pc` and `uni_pc_bh2`). Two properties decide
everything an operator cares about:

**Evaluations per step.** A 10-step Heun render calls the 33B transformer 20
times and costs twice a 10-step Euler render. The UI must show this or the
step count becomes a lie.

**Deterministic or stochastic.** Anything with `ancestral` or `sde` in the
name re-injects fresh noise at each step. That adds variety and can break up
artefacts, but it means a fixed seed no longer pins the trajectory the way a
deterministic sampler does — which undermines the seed sweeps the Studio is
built around.

| Family | Members | Evals/step | Stochastic | Character |
|---|---|---|---|---|
| Euler | `euler`, `euler_ancestral` | 1 | ancestral only | The baseline. Predictable, slightly soft. |
| Heun / midpoint | `heun`, `heunpp2`, `dpm_2`, `dpm_2_ancestral` | **2** | some | Second-order accuracy; twice the cost per step. |
| DPM-Solver++ multistep | `dpmpp_2m`, `dpmpp_3m_sde`, `dpmpp_2m_sde`(+`_gpu`, `_heun`) | 1 | `_sde` only | Reuses previous evaluations for higher-order accuracy at one call per step. The usual quality/cost sweet spot. |
| DPM-Solver++ single-step | `dpmpp_2s_ancestral`, `dpmpp_sde` | **2** | yes | Strong but expensive and non-reproducible. |
| **Refined exponential** | **`res_multistep`** *(ours)*, `_ancestral`, `_cfg_pp` | 1 | ancestral only | Exponential-integrator multistep, well suited to flow models. A sound default. |
| Linear multistep | `lms`, `ipndm`, `ipndm_v`, `deis` | 1 | no | Cheap and accurate on smooth ODEs; need a few steps of history, so weak at 4. |
| Newer solvers | `er_sde`, `seeds_2`, `seeds_3`, `sa_solver`, `sa_solver_pece`, `gradient_estimation`, `exp_heun_2_x0`, `exp_heun_2_x0_sde` | varies | some | Worth a look in a sweep; unvalidated here. |
| Distillation-specific | `lcm`, `ddpm` | 1 | `ddpm` yes | For their own training regimes, not ours. |
| Outside `KSAMPLER_NAMES` | `ddim`, `uni_pc`, `uni_pc_bh2` | 1 | no | Listed by `SAMPLER_NAMES` only, so `KSamplerSelect` offers them all the same. `uni_pc` is a respectable low-step multistep solver; unvalidated here. |
| **Adaptive — exclude** | `dpm_fast`, `dpm_adaptive` | **unbounded** | optional | `sample_dpm_adaptive` takes `sigma_min`/`sigma_max`, **not the sigma list** (`k_diffusion/sampling.py:701`): it chooses its own step count from an error tolerance. Render time becomes unpredictable, which breaks estimates, plan digests and the queue. These should not be in an exposed list. |
| **Inapplicable** | anything `*_cfg_pp`, `cfgpp_ud10_ab` | — | — | CFG++ variants; there is no CFG branch on distilled H3. |

## The interaction that decides how to expose this

Step count, scheduler and adapter are **not independent**.

A turbo LoRA is *timestep-distilled*: it was trained to jump along a
particular set of sigmas in 4 or 8 hops. Hand it a different schedule and the
hops land in the wrong places. That is a much sharper failure than the gentle
quality drift you get from changing scheduler on a 20-step base render — it
can be the difference between a clip and mush. `beta`'s de-duplication makes
this concrete: at 4 steps it may hand the sampler three sigmas where the
adapter expects four.

So the useful mental model is two regimes:

- **Full-quality (no adapter, ~20 steps).** Scheduler and sampler are quality
  and character dials. Safe to expose freely.
- **Distilled (4–8 steps).** The adapter owns the schedule. Exposing a free
  choice here mostly produces failures the operator will blame on the model.

Which argues for the shape:

1. **Adapters pin their own** scheduler and sampler where the author
   specified one (G11, G21) — the card is the right place for that truth.
2. **Curated set, not 45 × 9.** Offer maybe six samplers and five schedulers
   with a sentence each, and put the full list behind an "advanced" escape
   with a warning. Exclude `dpm_fast`/`dpm_adaptive`, the `cfg_pp` variants
   and `cfgpp_ud10_ab` entirely.
3. **Show evaluations per step** next to the choice, and fold it into the
   render estimate — a 2-eval sampler doubles the cost of every step.
4. **Mark stochastic samplers** as "varies between runs", because they change
   what a seed sweep means.
5. **Defaults per mode.** `simple` for base modes; whatever Block 1 shows for
   `ref2va`.

That is a genuinely good surface for a showcase app: it is the kind of control
a thin wrapper hides and a real tool explains. The explanations above are
roughly the tooltip copy.

## What is not worth exposing

- `denoise` below 1.0 on `BasicScheduler`. Partial denoising needs an input
  latent to refine; ours comes from the conditioning node. H3's
  video-to-video is Ref2VA with a video reference, not a low-denoise pass.
- CFG scale and negative prompts. No negative branch exists.
- The standalone scheduler nodes (`KarrasScheduler`, `BetaSamplingScheduler`,
  …) and the sigma manipulators (`SplitSigmas`, `FlipSigmas`,
  `SetFirstSigma`, `ExtendIntermediateSigmas`). These are for hand-built
  graphs; `BasicScheduler` plus a scheduler name covers the useful range.
  Revisit only if the editable graph (G35) ever exposes the engine chain.
