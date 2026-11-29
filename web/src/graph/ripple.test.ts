import { describe, expect, it } from 'vitest';
import type { RenderPlan } from '../api';
import { planRipple } from './ripple';

const base: RenderPlan = { plan_digest: 'a'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: 'turbo4', seed: 7, audio: true, estimated_seconds: 272 };

describe('planRipple', () => {
  it('names the facts a new plan moved and the estimate it changed', () => {
    const next: RenderPlan = { ...base, plan_digest: 'b'.repeat(64), seconds: 8, frames: 192, width: 768, height: 768, steps: 20, adapter: null, estimated_seconds: 785 };
    expect(planRipple(base, next)).toEqual({ labels: ['LENGTH', 'FRAME', 'STEPS'], estimate: '~5 min → ~13 min' });
  });

  it('says nothing when only the digest moved, and skips the estimate when it did not move', () => {
    expect(planRipple(base, { ...base, plan_digest: 'c'.repeat(64) })).toEqual({ labels: [], estimate: null });
    expect(planRipple(base, { ...base, seed: 9, audio: false, mode: 'fl2va' })).toEqual({ labels: ['MODE', 'SEED', 'AUDIO'], estimate: null });
  });
});
