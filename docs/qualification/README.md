# H3 qualification: harness and records

This folder holds the fixed inputs and the records of the qualification
described in [`../h3-qualification-plan.md`](../h3-qualification-plan.md),
plan version **A0-v1**. The harness that runs it is
[`tools/qualify.py`](../../tools/qualify.py).

LTX-2.5 has a separate [distilled baseline profile](ltx-baseline.md), exposed by
`qualify.py ltx-plan` and `qualify.py ltx-run`. Its evidence stays outside this
folder and does not share H3's prompts, anchors, CSVs, frame grid or adapters.

## What is here

| Path | What it is |
|---|---|
| `prompts/P1.txt`, `P2.txt`, `P3.txt` | The three prompts of the plan: quiet detail, fast action with a cut at 2.5 s, and a dialogue portrait. They are written in the structure of MiniMax's base prompt guide, for a 5 s clip. |
| `prompts/P3r-face.txt`, `P3r-face-clip.txt` | Block 7's reference-specific variant of P3, in the reference guide's structure. There is one file per reference set, because the prompt names exactly the references attached. |
| `prompts.sha256` | The digest of every prompt. The harness refuses a prompt that no longer matches it, because an edited prompt is a new plan version. |
| `results.csv` | One row per cell, written by the harness; it does not exist until the first session runs. |
| `anchors.csv` | One row per anchor render, with its session id, written by the harness. |
| `sigmas.csv` | The sigma schedule of every scheduler, step count and shift pair the recorded renders ran, written by `qualify.py sigmas`. |
| `ssim.csv` | Block 6: the structural similarity between each render and its source clip outside the mask, written by `qualify.py ssim`. |

The clips are kept outside the repository, under the directory passed as
`--clips`, in one folder per session. The CSV rows name them relative to that
directory.

## A session

A session is `A0 · cells · A0`. The harness renders the anchor, then each
requested cell, then the anchor again. Results from two sessions are
comparable only when their anchors agree, and `python tools/qualify.py
anchors` checks that mechanically. The strong signal is byte-identical output.

```sh
# The cells of a block and what they cost by the Studio's estimator.
python tools/qualify.py plan --block 1

# One sitting: take the dev lease first; one session at a time on the GB10.
python tools/qualify.py run --api http://<api-node>:52415 \
  --session 2026-09-24a --block 0 --clips ~/skulk-debug/qualification

# Winners at the trained canvas, as their own session.
python tools/qualify.py confirm --api http://<api-node>:52415 \
  --session 2026-09-25a --cell b1-beta-P1 --cell b1-normal-P1 \
  --clips ~/skulk-debug/qualification
```

Run the sessions under `caffeinate` from a machine that stays awake. The
harness is resumable:

- A cell already recorded for the session is skipped on a rerun.
- The opening anchor is rendered once.
- A closed session refuses to grow; start a new session id instead.

The anchors need the keyframe card and Block 7 needs the reference card. One
GB10 holds one H3 card comfortably, so a session that mixes them passes
`--swap`, which lets the harness delete the other H3 placement and place the
card the cell needs. Without `--swap`, a missing card stops the session with
the reason. Block 0's cold cells always re-place their card, because a cold
start is what they measure.

## ComfyUI's cache

ComfyUI keeps every node's output keyed by its inputs, for as long as its
process lives. A prompt submitted again unchanged is answered from that
cache in about two seconds, byte-identical and with no sampling. The first
Block 0 session found this: its warm renders and its closing anchor were all
cache hits. So the harness works around it in three ways:

- **Anchors are cold.** Both anchors re-place the card first, so each is
  always a real render from an empty cache. An anchor answered from the
  cache would agree with anything.
- **Warm renders draw their own seeds.** Block 0's warm cells use seeds 43
  to 47. The sampler runs on a new noise while the loaders and the text
  encoding stay cached, which is the staged state the warm half measures.
- **Cache hits are marked.** A render that reports no sampling time is
  marked `served from the engine's cache, not rendered` in `engine_match`.
  A session with such an anchor is reported as not a measurement.

## What a row records

Each row holds every factor the cell set: prompt, card, mode, canvas, length,
steps, adapter, sampler, scheduler, shifts, reference fidelity, references,
and seed. Beside those it holds what the host says the render ran with, in the
`ran_*` columns. A factor the cell leaves to the adapter or the card, such as
Block 2's shifts, is known only from that record. `shift_ratio` is derived
from the shifts that ran.

`engine_match` is `yes` only when every factor the cell set is what ran.
Anything else names the difference: a host that silently ignored a field
cannot pass a cell off as measured. Clips are verified against the digest the
host reports before they are kept.

`observation` is left empty for the person judging the clip. Tom judges the
confirmation cells by eye.

## The sigma schedules

Block 2 asks for the sigma list each cell actually ran, to catch `beta`
handing a 4-step adapter fewer stops than it was distilled for. A render's
schedule is fixed by its scheduler, its step count and the two shifts it ran
with, and every row records those. So the list is computed afterwards with
the pinned ComfyUI's own `calculate_sigmas`, exactly as `BasicScheduler` asks
it, without loading the model:

```sh
<comfy-runtime-python> tools/qualify.py sigmas --comfy <pinned-ComfyUI-checkout>
```

Run it on the render host with the Python of the ComfyUI runtime Skulk
provisioned there. A row whose `count` is below `expected` names a schedule
that dropped stops.

## Blocks 5 and 6: the ControlNet

These blocks send the `control`, `mask` and `source_video` parts that only a
Skulk build carrying Arc B's B4 accepts (`initiative/video-controlnet`), so
they run on a render host deployed from that branch. Each session supplies
its media by flag:

| Flag | Block | What it is |
|---|---|---|
| `--canny`, `--depth`, `--pose` | 5 | Control clips derived from one real clip, the session's P3 render: edges with ComfyUI's core `Canny`, depth with Depth Anything 3, pose with SDPose |
| `--shapes` | 5 | A synthetic moving-shape clip, the stress case |
| `--mask-small`, `--mask-large`, `--mask-moving` | 6 | Masks, white marking what to regenerate |
| `--source` | 6 | The clip behind the mask, an earlier A0 render |

Every row checks that the host's record names the ControlNet inputs it read
and the strength and window it applied, so a render the ControlNet never
touched cannot pass as a finding.

Block 6 asks one question: does the unmasked region come back unchanged?
`qualify.py ssim` answers it for every Block 6 render of one session that
kept a source, because each session may render from its own media. It
fits the source and the mask to the render exactly as the ControlNet node
fits them, holding the last frame and cropping the centre. It then reports
structural similarity over the unmasked pixels, using scikit-image's default
form: a 7 by 7 window with sample covariance. Like `sigmas`, it runs under
the render host's ComfyUI Python, which carries PyAV and NumPy:

```sh
<comfy-runtime-python> tools/qualify.py ssim --clips ~/skulk-debug/qualification \
  --session 2026-09-26a --source <a0-render.mp4> --mask-small <mask.png> --mask-large <mask.png> \
  --mask-moving <mask.mp4>
```

## Not in the harness yet

- **Block 0, step 4**, peak memory with and without the text encoder
  resident, depends on the encoder's device, which is a node setting and not
  a request field. Every row records peak memory, so the comparison is two
  sessions either side of that setting.
