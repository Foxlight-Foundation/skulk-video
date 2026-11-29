# LTX-2.5 distilled baseline

`tools/qualify.py ltx-plan` and `ltx-run` expose the versioned
`ltx-distilled-baseline-v1` profile. It uses the same Studio planner and typed
Skulk API client as the capability. This is an operator tool outside the signed
bundle. It collects API, resolved-setting, task-binding and byte-integrity
evidence; it does not create a registry qualification or a hardware allowlist.

## Plan and prerequisites

The five cases are text, identical-seed repeat, first frame, first/last frames
and a first frame plus a timed middle keyframe. They request 512×512, two seconds,
24 fps, 49 frames, seed 7, audio, distilled two-stage generation and convolutional
decoding. The request has an eight-step base; the reported sampling count must
include the three refinement steps. H3 adapters, shifts, schedulers and its
17k+5 frame grid are not applied.

The fixed prompt describes a red ball rolling across a blue tabletop under a
fixed camera. Supply two suitable PNG, JPEG or WebP anchor images, at most
16 MiB each. The second image serves as the last frame in one case and the
one-second middle frame in another. Both files are snapshotted once and their
exact bytes are retained. The API remains responsible for decoding input media.

The exact selected card must already be mounted and ready as one single-host
placement with an observed installed-engine/card identity. Studio's planner
must resolve a render host for all five requests before creating the evidence
session or making the first submission. Compatible untested GPUs
can run the profile. Missing metadata, inputs or capacity produce an explicit
error; the tool does not install engines, place or evict models, swap cards,
change memory guards or pool memory across hosts. Coordinate shared hardware
through its normal operator reservation before running the profile.

```sh
# Offline: show the fixed cases without contacting a host.
uv run python tools/qualify.py ltx-plan --model 'owner/exact-selected-card'

# Use an API with that exact card already ready. Evidence stays outside Git.
uv run python tools/qualify.py ltx-run \
  --api 'http://<api-host>:52415' --model 'owner/exact-selected-card' \
  --session baseline-001 --clips ~/video-qualification \
  --first-frame first.png --last-frame last.png --timeout 7200
```

Both direct-script and `python -m tools.qualify` entry points work. The deadline
is per case. Choose a new bounded session name for each attempt; existing
sessions cannot be overwritten or silently extended.

## What the report proves

Each private session contains `report.json`, one receipt and collected MP4 per
case, and both original input snapshots. Receipts preserve the resolved Studio
plan, submitted fields, input digests/roles/times, actual job settings, the
bound task's card/engine/host fingerprint, downloaded digest/size and wall time.
The task's reference inventory must match the submitted bytes, slots and times.
Every case must retain the same exact preflight execution identity. A missing
task, changed identity, substituted settings, wrong frame/audio metadata or
different downloaded bytes cannot pass. Partial receipts and already collected
clips remain available on failure; later cases are not submitted.

`api_integrity_pass` means only that these API/metadata/integrity checks passed.
`not_evaluated` explicitly lists decoded media, perceptual quality, semantic
audio, lifecycle and whole-host peak memory. The reported runner peak, when
present in the raw job, is separate from external whole-host measurements.
Repeat cache reuse is recorded; its wall time is not a fresh sampling benchmark.
Visual anchors, motion, audio alignment and decoded frame counts still need
their own retained review. Advanced workflows and H3 regression remain separate
qualification profiles.

A known unfinished job receives a cancellation request on timeout or
interruption. The receipt records the request, not terminal cancellation proof;
reconcile the job before starting another attempt. A definite create refusal
and a lost/ambiguous create acknowledgement are recorded separately. Ambiguous
submissions are never automatically retried: inspect the host before trying a
new session so an accepted job with a lost acknowledgement is not duplicated.
