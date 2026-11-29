import { describe, expect, it } from 'vitest';
import type { RenderRequest, RenderResult, Status } from '../../api';
import { agoWord, dayLabel, filtered, fleetMinutes, memberCounts, seedRange } from './facts';

const row = (id: string, state: Status<RenderRequest, RenderResult>['state'], seed?: number, seconds?: number): Status<RenderRequest, RenderResult> => ({
  operation_id: id,
  state,
  submission: 'accepted',
  submitted_at: 1,
  updated_at: 1,
  stale: false,
  input_digest: 'd',
  input: { prompt: 'x', ...(seed === undefined ? {} : { seed }) },
  ...(seconds === undefined ? {} : { result: { job_id: id, video_path: 'v', sha256: 's', size_bytes: 1, width: 1, height: 1, frame_count: 1, fps: 24, seconds: 4, total_generation_time: seconds } }),
});

describe('renders facts', () => {
  it('names the day and the age', () => {
    const now = new Date(2026, 8, 18, 12, 0, 0).getTime();
    expect(dayLabel(Math.floor(now / 1000) - 3600, now)).toBe('today');
    expect(dayLabel(Math.floor(now / 1000) - 86400, now)).toBe('yesterday');
    expect(dayLabel(Math.floor(now / 1000) - 5 * 86400, now)).toMatch(/13/);
    expect(agoWord(Math.floor(now / 1000) - 10, now)).toBe('just now');
    expect(agoWord(Math.floor(now / 1000) - 720, now)).toBe('12 min ago');
    expect(agoWord(Math.floor(now / 1000) - 5 * 3600, now)).toBe('5 h ago');
    expect(agoWord(Math.floor(now / 1000) - 3 * 86400, now)).toBe('3 d ago');
  });

  it('describes a sweep and the fleet time', () => {
    const members = [row('a', 'succeeded', 7, 120), row('b', 'running', 8), row('c', 'queued', 10), row('d', 'cancelled', 9)];
    expect(seedRange(members)).toBe('seeds 7 to 10');
    expect(seedRange([row('a', 'succeeded', 7)])).toBe('seed 7');
    expect(seedRange([row('a', 'succeeded')])).toBe('seeds auto');
    expect(memberCounts(members)).toBe('1 done · 1 running · 1 queued · 1 stopped');
    expect(fleetMinutes([row('a', 'succeeded', 7, 121), row('b', 'succeeded', 8, 200)])).toBe(5);
  });

  it('filters by state', () => {
    const rows = [row('a', 'succeeded'), row('b', 'failed'), row('c', 'running'), row('d', 'queued'), row('e', 'cancelled'), { ...row('f', 'interrupted'), submission: 'accepted' as const }, { ...row('g', 'interrupted'), submission: 'uncertain' as const }];
    expect(filtered(rows, 'all')).toHaveLength(7);
    expect(filtered(rows, 'succeeded').map((r) => r.operation_id)).toEqual(['a']);
    // Cancelled takes and unconfirmed submissions are not failures.
    expect(filtered(rows, 'failed').map((r) => r.operation_id)).toEqual(['b']);
    expect(filtered(rows, 'running').map((r) => r.operation_id)).toEqual(['c', 'd', 'f']);
  });
});
