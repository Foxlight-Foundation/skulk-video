import { describe, expect, it } from 'vitest';
import type { RenderPlan } from '../../api';
import { canvasFromWord, chipKind, elapsedWord, frameWord, guidanceWord, laneWord, lengthWord, modeWord, referenceRole, renderHint, seedWord, stepsWord, takeMeta, takeTitle } from './facts';

const plan: RenderPlan = { plan_digest: 'p', model: 'h3', display_name: 'MiniMax H3', mode: 'fl2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6', estimated_seconds: 300 };

describe('compose facts', () => {
  it('names references and chips', () => {
    expect(referenceRole({ role: 'first_frame', sha256: 'a', label: 'a', kind: 'image' })).toBe('start');
    expect(referenceRole({ role: 'last_frame', sha256: 'a', label: 'a', kind: 'image' })).toBe('end');
    expect(referenceRole({ role: 'keyframe', sha256: 'a', label: 'a', kind: 'image', at: 3 })).toBe('at 3 s');
    expect(referenceRole({ role: 'reference', sha256: 'a', label: 'a', kind: 'audio' })).toBe('audio ref');
    expect(referenceRole({ role: 'reference', sha256: 'a', label: 'a', kind: 'video' })).toBe('style');
    expect(chipKind('video')).toBe('clip');
    expect(chipKind('audio')).toBe('audio');
  });

  it('words the slate from the plan first, then the choices', () => {
    expect(modeWord('auto', null)).toBe('auto');
    expect(modeWord('auto', plan)).toBe('frames → video + audio');
    expect(lengthWord(null, plan, null)).toBe('4 s · 107 fr');
    expect(lengthWord(6, null, null)).toBe('6 s');
    expect(lengthWord(null, null, { ready: true, api_reachable: true, clip_seconds: [4, 15] })).toBe('4 s · default');
    expect(lengthWord(null, null, null)).toBe('default');
    // An LTX card renders five seconds when none is chosen, not its one-second minimum.
    expect(lengthWord(null, null, { ready: true, api_reachable: true, default_model: 'ltx', engines: [{ model: 'ltx', family: 'ltx-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, min_seconds: 1, max_seconds: 20, default_seconds: 5, fps: 24 }] })).toBe('5 s · default');
    expect(frameWord('16:9', null, plan)).toBe('16:9 · 1344×768');
    expect(frameWord(null, '1024x768', null)).toBe('1024x768');
    expect(frameWord(null, null, null)).toBe('card default');
    expect(stepsWord(4, null)).toBe('4 · fastest');
    expect(stepsWord(8, null)).toBe('8');
    expect(stepsWord(null, null)).toBe('card default');
    expect(seedWord(null, false)).toBe('auto');
    expect(seedWord(7, true)).toBe('7 · locked');
  });

  it('hints what Render needs', () => {
    expect(renderHint('', null, false)).toBe('write something to render');
    expect(renderHint('x', null, true)).toBe('planning');
    expect(renderHint('x', null, false)).toBe('plan to render');
    expect(renderHint('x', { ...plan, render_host: null }, false)).toBe('the model is not placed');
    expect(renderHint('x', plan, false)).toBe('est. 5 min on kite6');
    expect(renderHint('x', { ...plan, estimated_seconds: null }, false)).toBe('on kite6 · no estimate yet');
  });

  it('words elapsed time and takes', () => {
    expect(elapsedWord(100, null, 118000)).toBe('18 s');
    expect(elapsedWord(100, 221, 0)).toBe('2 min 01');
    const row = { operation_id: 'r', state: 'succeeded' as const, submission: 'accepted' as const, submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input: { prompt: 'x', seed: 7 }, result: { job_id: 'j', video_path: 'v.mp4', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46, total_generation_time: 121 } };
    expect(takeTitle(row)).toBe('take · seed 7');
    expect(takeTitle({ ...row, input: { prompt: 'x' } })).toBe('take · seed auto');
    expect(takeMeta(row)).toBe('1344×768 · seed 7 · rendered in 2 min 01');
  });
  it('reads the plan readout in the page\'s words, never identifiers', () => {
    expect(laneWord('comfy-cuda')).toBe('ComfyUI · NVIDIA');
    expect(laneWord('comfy-rocm')).toBe('ComfyUI · AMD');
    expect(laneWord('mlx_video-metal')).toBe('Apple MLX');
    expect(laneWord('something-new')).toBe('something-new');
    expect(laneWord(null)).toBeUndefined();
    expect(canvasFromWord('aspect_ratio')).toBe('from the frame');
    expect(canvasFromWord('card')).toBe('card default');
    expect(canvasFromWord(undefined)).toBeUndefined();
    expect(guidanceWord({ video_cfg: 3, audio_cfg: 7, stg_scale: 1, modality_scale: 3 })).toEqual({ value: 'picture 3 · sound 7', meta: 'motion coherence 1 · sound sync 3' });
    expect(guidanceWord({ stg_scale: 1 })).toEqual({ value: 'card default', meta: 'motion coherence 1' });
    expect(guidanceWord(null)).toBeNull();
    expect(guidanceWord({})).toBeNull();
  });
});
