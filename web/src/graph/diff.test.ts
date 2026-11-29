import { describe, expect, it } from 'vitest';
import { requestDiff } from './diff';

describe('requestDiff', () => {
  const rendered = { prompt: 'A fox', mode: 'fl2va' as const, seconds: 4, aspect_ratio: '16:9', steps: 4, lora: 'turbo4', seed: 7, audio: true, references: [{ role: 'first_frame' as const, asset_sha256: 'a'.repeat(64) }] };

  it('names every fact that moved since the take, in the bar’s words', () => {
    const now = { ...rendered, prompt: 'A red fox', seconds: 8, size: '768x768', steps: 20, lora: null, seed: 9, audio: false, references: [] };
    expect(requestDiff(now, rendered)).toEqual(['prompt', 'length 4 → 8 s', 'frame 16:9 → 768x768', 'quality 4 · turbo4 → 20', 'seed 7 → 9', 'audio generated → silent', 'references 1 → 0']);
  });

  it('ignores an unlocked seed, which every new take draws afresh', () => {
    // After a take the draft's seed is auto again; that is not a change the operator made.
    expect(requestDiff({ ...rendered, seed: null }, rendered)).toEqual([]);
    expect(requestDiff({ ...rendered, seed: 7 }, { ...rendered, seed: null })).toEqual(['seed auto → 7']);
  });

  it('says nothing when nothing moved, or when there is no take', () => {
    expect(requestDiff(rendered, rendered)).toEqual([]);
    expect(requestDiff({ ...rendered, references: [{ role: 'first_frame', asset_sha256: 'a'.repeat(64) }] }, rendered)).toEqual([]);
    // The order of the references is part of the request.
    const two = { ...rendered, references: [{ role: 'reference' as const, asset_sha256: 'b'.repeat(64) }, { role: 'reference' as const, asset_sha256: 'c'.repeat(64) }] };
    expect(requestDiff({ ...two, references: [...two.references].reverse() }, two)).toEqual(['references 2 → 2']);
    expect(requestDiff(rendered, undefined)).toEqual([]);
    expect(requestDiff({ prompt: 'x' }, { prompt: 'x', audio: true })).toEqual([]);
  });

  it('names each LTX workflow choice that moved, in plain words', () => {
    const ltx = { prompt: 'A fox', pipeline: 'distilled_two_stage' as const, decoder: 'convolutional' as const };
    const now = {
      ...ltx,
      pipeline: 'retake' as const,
      decoder: 'diffusion' as const,
      negative_prompt: 'blur',
      generated_keyframe_interval: 8,
      duration: 'auto' as const,
      duration_min_seconds: 2,
      editing: { operation: 'retake' as const, start_seconds: 1, end_seconds: 2 },
      prompt_relay: { segments: [{ prompt: 'dawn', length: 1 }, { prompt: 'dusk', length: 1 }] },
      audio_conditioning: { start_seconds: 3 },
    };
    expect(requestDiff(now, ltx)).toEqual([
      'workflow Distilled · two stages → Retake a region',
      'decoder standard decoder → diffusion decoder',
      'negative prompt',
      'generated keyframe interval off → 8',
      'duration fixed → automatic from 2 s',
      'retake region',
      'scenes 0 → 2',
      'source audio from 3 s',
    ]);
    expect(requestDiff(ltx, now)).toContain('edit removed');
    expect(requestDiff(ltx, ltx)).toEqual([]);
    const edited = { ...now, prompt_relay: { segments: [{ prompt: 'first light', length: 1 }, { prompt: 'dusk', length: 2 }] } };
    expect(requestDiff(edited, now)).toEqual(['scene prompts']);
    expect(requestDiff({ prompt: 'A fox' }, { prompt: 'A fox', decoder: 'convolutional' })).toEqual([]);
  });

  it('sees an adapter strength that moved alone', () => {
    expect(requestDiff({ ...rendered, lora_strength: 0.8 }, rendered)).toEqual(['quality 4 · turbo4 → 4 · turbo4 × 0.8']);
  });

  it('treats an absent mode, seconds and model as their defaults', () => {
    // A take records the card its plan chose; a draft following the default has not changed card.
    expect(requestDiff({ prompt: 'x' }, { prompt: 'x', mode: 'fl2va', seconds: 4, model: 'm' })).toEqual(['mode fl2va → auto', 'length 4 → default']);
    expect(requestDiff({ prompt: 'x', model: 'n' }, { prompt: 'x', model: 'm' })).toEqual(['model m → n']);
    // A draft back on the default renders on the default's card.
    expect(requestDiff({ prompt: 'x' }, { prompt: 'x', model: 'm' }, 'n')).toEqual(['model m → n']);
    expect(requestDiff({ prompt: 'x' }, { prompt: 'x', model: 'n' }, 'n')).toEqual([]);
    // The newer LTX workflows count as changes too.
    expect(requestDiff({ prompt: 'x', union_control: { guide: 'depth' } }, { prompt: 'x' })).toEqual(['depth guide']);
    expect(requestDiff({ prompt: 'x', inpainting: { left: 64, top: 0 } }, { prompt: 'x' })).toEqual(['source at 64, 0 px']);
    expect(requestDiff({ prompt: 'x', temporal_upscalings: 1 }, { prompt: 'x' })).toEqual(['double frame rate']);
  });

  it('names each engine setting that moved since the take, blank as the default', () => {
    const rendered = { prompt: 'fox', sampler: 'euler', scheduler: 'beta', video_shift: 9 };
    expect(requestDiff({ prompt: 'fox', sampler: 'heun', scheduler: 'beta' }, rendered)).toEqual(['sampler euler → heun', 'video shift 9 → default']);
    expect(requestDiff({ prompt: 'fox', reference_fidelity: 'max' }, { prompt: 'fox' })).toEqual(['reference sizing default → max']);
  });

  it('names what the shot follows and how, when it moved since the take', () => {
    const clip = { role: 'control' as const, asset_sha256: 'f'.repeat(64) };
    const followed = { prompt: 'fox', references: [clip], control_kind: 'pose' as const };
    expect(requestDiff({ ...followed, control_kind: 'edges', control_strength: 0.6, control_end: 0.5 }, followed)).toEqual([
      'follows pose → edges',
      'ControlNet strength default → 0.6',
      'ControlNet until default → 0.5',
    ]);
  });
});
