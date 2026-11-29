import { describe, expect, it } from 'vitest';
import type { RenderPlan, RenderRequest, RenderResult, Status } from '../api';
import { batchProgress, grouped, planShape, randomId, randomSeed, SEED_SPAN, seedAt, sweepBase, uniform } from './sweeps';

const plan: RenderPlan = { plan_digest: 'p', model: 'h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true };

const row = (id: string, submitted: number, input?: RenderRequest, state: Status<RenderRequest, RenderResult>['state'] = 'succeeded', progress?: number): Status<RenderRequest, RenderResult> => ({
  operation_id: id,
  state,
  submission: 'accepted',
  submitted_at: submitted,
  updated_at: submitted,
  stale: false,
  input_digest: 'd',
  ...(input === undefined ? {} : { input }),
  ...(progress === undefined ? {} : { progress }),
});

describe('sweeps', () => {
  it('walks seeds within the span and mints ids in the grammar', () => {
    expect(seedAt(5, 2)).toBe(7);
    expect(seedAt(SEED_SPAN - 1, 1)).toBe(0);
    expect(randomSeed()).toBeLessThan(SEED_SPAN);
    expect(randomId()).toMatch(/^[a-f0-9]{32}$/);
    expect(randomId()).not.toBe(randomId());
  });

  it('holds the plan shape fixed across a sweep', () => {
    expect(planShape(plan)).toBe(planShape({ ...plan, seed: 9, plan_digest: 'q', canvas_from: 'card' }));
    expect(planShape(plan)).not.toBe(planShape({ ...plan, steps: 8 }));
    // An LTX workflow the card resolves differently is a different sweep.
    expect(planShape({ ...plan, pipeline: 'distilled_two_stage' })).not.toBe(planShape({ ...plan, pipeline: 'dfr' }));
    expect(planShape({ ...plan, sampling_stage_steps: [8, 3] })).not.toBe(planShape({ ...plan, sampling_stage_steps: [8, 3, 4] }));
    expect(planShape(plan)).not.toBe(planShape({ ...plan, render_host: 'kite5' }));
    // Every engine setting is part of what a sweep compares across, and the
    // estimate, which learns between members, is not.
    expect(planShape(plan)).not.toBe(planShape({ ...plan, sampler: 'heun' }));
    expect(planShape(plan)).not.toBe(planShape({ ...plan, scheduler: 'beta' }));
    expect(planShape(plan)).not.toBe(planShape({ ...plan, video_shift: 9 }));
    expect(planShape(plan)).not.toBe(planShape({ ...plan, audio_shift: 2 }));
    expect(planShape(plan)).not.toBe(planShape({ ...plan, reference_fidelity: 'max' }));
    expect(planShape(plan)).toBe(planShape({ ...plan, estimated_seconds: 999, estimate_basis: 'learned from 2 renders on kite6' }));
  });

  it('strips what varies between members and tells a uniform sweep from a mixed one', () => {
    expect(sweepBase({ prompt: 'x', seed: 1, plan_digest: 'p', batch: 'b', steps: 4 })).toEqual({ prompt: 'x', steps: 4 });
    const a = row('a', 1, { prompt: 'x', seed: 1, batch: 'b', references: [{ role: 'reference', asset_sha256: 'f'.repeat(64) }] });
    const b = row('b', 2, { prompt: 'x', seed: 2, batch: 'b', references: [{ asset_sha256: 'f'.repeat(64), role: 'reference' }] });
    const c = row('c', 3, { prompt: 'y', seed: 3, batch: 'b' });
    expect(uniform([a, b])).toBe(true);
    expect(uniform([a, c])).toBe(false);
    expect(uniform([row('d', 4)])).toBe(false);
  });

  it('collapses a batch into one group at its newest member, oldest first inside', () => {
    const rows = [
      row('n', 9, { prompt: 'solo' }),
      row('b2', 5, { prompt: 'x', batch: 'b', seed: 2 }, 'running', 0.5),
      row('o', 4, { prompt: 'other' }),
      row('b1', 3, { prompt: 'x', batch: 'b', seed: 1 }),
      row('lone', 1, { prompt: 'z', batch: 'single' }),
    ];
    const groups = grouped(rows);
    expect(groups.map((group) => (group.kind === 'batch' ? `batch:${group.batch}` : group.row.operation_id))).toEqual(['n', 'batch:b', 'o', 'lone']);
    const batch = groups[1];
    expect(batch?.kind === 'batch' && batch.members.map((member) => member.operation_id)).toEqual(['b1', 'b2']);
    expect(batch?.kind === 'batch' && batchProgress(batch.members)).toBe(0.75);
    expect(batchProgress([])).toBe(0);
  });
});
