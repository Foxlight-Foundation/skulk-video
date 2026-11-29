import { beforeEach, describe, expect, it } from 'vitest';
import type { RenderRequest, RenderResult, Status } from '../api';
import { useNoticesStore, useSessionStore } from '../state';
import { outcomeNotices, tellOutcomes } from './outcomes';

const row = (id: string, state: Status<RenderRequest, RenderResult>['state'], extra: Partial<Status<RenderRequest, RenderResult>> = {}): Status<RenderRequest, RenderResult> => ({ operation_id: id, state, submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input: { prompt: 'x', seed: 7 }, ...extra });

describe('take outcomes', () => {
  beforeEach(() => {
    useNoticesStore.setState({ notices: [] });
  });

  it('tells only takes this page saw in flight, and never a cancellation', () => {
    const previous = [row('a', 'running'), row('b', 'queued'), row('c', 'running'), row('d', 'succeeded')];
    const current = [row('a', 'succeeded'), row('b', 'failed', { error: 'the render failed on the host' }), row('c', 'cancelled'), row('d', 'succeeded'), row('e', 'succeeded')];
    const { finished, failed, uncertain } = outcomeNotices([...previous, row('u', 'queued')], [...current, row('u', 'interrupted', { submission: 'uncertain' })]);
    expect(finished.map((take) => take.operation_id)).toEqual(['a']);
    expect(failed.map((take) => take.operation_id)).toEqual(['b']);
    // A submission that never confirmed is said quietly, not as a failure.
    expect(uncertain.map((take) => take.operation_id)).toEqual(['u']);
  });

  it('tells one take with Open, and a sweep in one line', () => {
    tellOutcomes([row('a', 'running')], [row('a', 'failed', { error: 'the render failed on the host' })]);
    const [notice] = useNoticesStore.getState().notices;
    expect(notice).toMatchObject({ tone: 'danger', title: 'take · seed 7 failed', body: 'the render failed on the host', action: 'Open' });
    notice?.onAction?.();
    expect(useSessionStore.getState()).toMatchObject({ view: 'detail', selectedRenderId: 'a' });
    tellOutcomes([row('x', 'running'), row('y', 'running')], [row('x', 'succeeded'), row('y', 'succeeded')]);
    expect(useNoticesStore.getState().notices.at(-1)).toMatchObject({ tone: 'live', title: '2 takes finished' });
    useNoticesStore.getState().notices.at(-1)?.onAction?.();
    expect(useSessionStore.getState().view).toBe('renders');
  });
});
