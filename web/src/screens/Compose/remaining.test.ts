import { describe, expect, it } from 'vitest';
import type { RenderRequest, RenderResult, Status } from '../../api';
import { remainingWord, takeFailure, takeStatus, thumbOf } from './facts';

const row = (state: Status<RenderRequest, RenderResult>['state'], extra: Partial<Status<RenderRequest, RenderResult>> = {}): Status<RenderRequest, RenderResult> => ({ operation_id: 'a', state, submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', ...extra });

describe('take words', () => {
  it('says how long a take has left from its estimate, then its own progress', () => {
    const now = 1_000_000;
    expect(remainingWord(row('queued'), { seconds: 240 }, now)).toBe('about 4 min once it starts');
    expect(remainingWord(row('queued'), undefined, now)).toBeUndefined();
    // Before progress is measured, the estimate counts down.
    expect(remainingWord(row('running'), { seconds: 240, runningSince: now - 60_000 }, now)).toBe('about 3 min left');
    // Measured progress outweighs the estimate.
    expect(remainingWord(row('running', { progress: 0.25 }), { seconds: 240, runningSince: now - 30_000 }, now)).toBe('about 2 min left');
    expect(remainingWord(row('running'), { seconds: 240, runningSince: now - 300_000 }, now)).toBe('finishing');
    expect(remainingWord(row('running'), { seconds: 240 }, now)).toBeUndefined();
    expect(remainingWord(row('succeeded'), { seconds: 240, runningSince: now }, now)).toBeUndefined();
  });

  it('tells queued, cancelled and unconfirmed takes from failures', () => {
    expect(takeStatus(row('queued'))).toBe('queued');
    expect(takeStatus(row('interrupted'))).toBe('running');
    expect(takeStatus(row('interrupted', { submission: 'uncertain' }))).toBe('uncertain');
    expect(takeFailure(row('cancelled', { error: 'the job was cancelled' }))).toBe('cancelled');
    expect(takeFailure(row('interrupted', { submission: 'uncertain', error: 'backend submission uncertain' }))).toBe('may not have started');
    expect(takeFailure(row('failed', { error: 'the render failed on the host' }))).toBe('the render failed on the host');
  });

  it('says a finished take whose clip was removed to make room', () => {
    const done = row('succeeded', { result: { job_id: 'job-1', video_path: 'renders/job-1.mp4', thumbnail_path: 'renders/job-1.jpg', sha256: 's', size_bytes: 1, width: 512, height: 512, frame_count: 25, fps: 24, seconds: 1 } });
    const pruned = new Set(['job-1']);
    expect(takeStatus(done, pruned)).toBe('removed');
    expect(takeFailure(done, pruned)).toBe('clip removed');
    expect(thumbOf(done, { render: (path) => new URL(`http://127.0.0.1:1/${path}`) }, pruned)).toBeUndefined();
    expect(takeStatus(done, new Set())).toBe('succeeded');
  });
});
