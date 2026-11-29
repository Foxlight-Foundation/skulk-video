import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { RefineRequest, RefineResult, Status, StudioClient } from '../api';
import { POLL_MS, useRefineStore } from './operations';
import { useRefinerStore } from './refiner';

const status = (state: Status<RefineRequest, RefineResult>['state'], result?: RefineResult): Status<RefineRequest, RefineResult> => ({
  operation_id: 'ref1',
  state,
  submission: 'accepted',
  submitted_at: 1,
  updated_at: 1,
  stale: false,
  input_digest: 'd',
  ...(result === undefined ? {} : { result }),
});

const result = (prompt: string, truncated: boolean): RefineResult => ({ prompt, prompt_path: 'p', guide: 'base', guide_sha256: 'g', model: 'qwen', mode: 't2va', elapsed_seconds: 3, truncated });

describe('refiner store', () => {
  const refine = { start: vi.fn(), status: vi.fn(), cancel: vi.fn() };
  const media = { refinement: vi.fn() };
  beforeEach(() => {
    vi.useFakeTimers();
    useRefinerStore.getState().dismiss();
    useRefineStore.setState({ rows: [] });
    refine.start.mockReset();
    refine.status.mockReset();
    refine.cancel.mockReset();
    media.refinement.mockReset();
    setClient({ refine, media } as unknown as StudioClient);
  });
  afterEach(() => {
    useRefinerStore.getState().dismiss();
    setClient(null);
    vi.useRealTimers();
  });

  it('starts with a fresh id, follows the run on the cadence, and takes the whole prompt when cut', async () => {
    refine.start.mockResolvedValue(status('queued'));
    refine.status.mockResolvedValueOnce(status('running')).mockResolvedValueOnce(status('succeeded', result('short', true)));
    media.refinement.mockResolvedValue('the whole rewritten prompt');
    await useRefinerStore.getState().start({ prompt: 'a red fox' });
    expect(refine.start).toHaveBeenCalledWith({ prompt: 'a red fox' }, expect.stringMatching(/^[a-f0-9]{32}$/));
    expect(useRefinerStore.getState().status?.state).toBe('running');
    await vi.advanceTimersByTimeAsync(POLL_MS.refine);
    expect(useRefinerStore.getState().status?.state).toBe('succeeded');
    expect(useRefinerStore.getState().refined).toBe('the whole rewritten prompt');
    expect(useRefinerStore.getState().mine).toBe('a red fox');
    await vi.advanceTimersByTimeAsync(POLL_MS.refine * 2);
    expect(refine.status).toHaveBeenCalledTimes(2);
  });

  it('keeps the result prompt when it was not cut, cancels, and dismisses', async () => {
    refine.start.mockResolvedValue(status('running'));
    refine.status.mockResolvedValue(status('succeeded', result('done', false)));
    await useRefinerStore.getState().start({ prompt: 'x' });
    expect(useRefinerStore.getState().refined).toBe('done');
    expect(media.refinement).not.toHaveBeenCalled();
    refine.start.mockResolvedValue(status('queued'));
    refine.status.mockResolvedValue(status('queued'));
    await useRefinerStore.getState().start({ prompt: 'y' });
    refine.cancel.mockResolvedValue(status('cancelled'));
    await useRefinerStore.getState().cancel();
    expect(useRefinerStore.getState().status?.state).toBe('cancelled');
    useRefinerStore.getState().dismiss();
    expect(useRefinerStore.getState().operationId).toBeNull();
  });

  it('records a refusal', async () => {
    refine.start.mockRejectedValue(new Error('set the clip length to refine with timed keyframes'));
    await useRefinerStore.getState().start({ prompt: 'x' });
    expect(useRefinerStore.getState().error).toBe('set the clip length to refine with timed keyframes');
  });

  it('drops a late answer once another refinement is selected, and diffs a shown one against its own prompt', async () => {
    let answer: (value: Status<RefineRequest, RefineResult>) => void = () => undefined;
    refine.start.mockResolvedValue(status('running'));
    refine.status.mockImplementationOnce(() => new Promise<Status<RefineRequest, RefineResult>>((resolve) => { answer = resolve; }));
    const first = useRefinerStore.getState().start({ prompt: 'first' });
    await vi.advanceTimersByTimeAsync(0);
    useRefinerStore.getState().dismiss();
    answer(status('succeeded', result('late', false)));
    await first;
    expect(useRefinerStore.getState().status).toBeNull();
    expect(useRefinerStore.getState().refined).toBeNull();
    refine.status.mockResolvedValue({ ...status('succeeded', result('rewritten', false)), input: { prompt: 'the original' } });
    await useRefinerStore.getState().show('ref1');
    expect(useRefinerStore.getState().mine).toBe('the original');
    expect(useRefinerStore.getState().refined).toBe('rewritten');
  });

  it('keeps the newest start when an older one answers late, and drops a late whole-prompt fetch', async () => {
    let answerOld: (value: Status<RefineRequest, RefineResult>) => void = () => undefined;
    refine.start
      .mockImplementationOnce(() => new Promise<Status<RefineRequest, RefineResult>>((resolve) => { answerOld = resolve; }))
      .mockResolvedValueOnce({ ...status('running'), operation_id: 'new' });
    refine.status.mockResolvedValue({ ...status('running'), operation_id: 'new' });
    const old = useRefinerStore.getState().start({ prompt: 'old' });
    const fresh = useRefinerStore.getState().start({ prompt: 'new' });
    await fresh;
    answerOld({ ...status('succeeded', result('old done', false)), operation_id: 'old' });
    await old;
    expect(useRefinerStore.getState().operationId).toBe('new');
    expect(useRefinerStore.getState().mine).toBe('new');
    expect(useRefinerStore.getState().refined).toBeNull();
    useRefinerStore.getState().dismiss();
    let answerWhole: (value: string) => void = () => undefined;
    media.refinement.mockImplementation(() => new Promise<string>((resolve) => { answerWhole = resolve; }));
    refine.start.mockResolvedValue(status('running'));
    refine.status.mockResolvedValue(status('succeeded', result('cut', true)));
    const cut = useRefinerStore.getState().start({ prompt: 'cut' });
    await vi.advanceTimersByTimeAsync(0);
    useRefinerStore.getState().dismiss();
    answerWhole('the whole late prompt');
    await cut;
    expect(useRefinerStore.getState().refined).toBeNull();
  });

  it('tries again when a status request fails, and drops a late cancel', async () => {
    refine.start.mockResolvedValue(status('running'));
    refine.status.mockRejectedValueOnce(new Error('the studio did not answer in time')).mockResolvedValueOnce(status('succeeded', result('done', false)));
    await useRefinerStore.getState().start({ prompt: 'x' });
    expect(useRefinerStore.getState().status?.state).toBe('running');
    await vi.advanceTimersByTimeAsync(POLL_MS.refine);
    expect(useRefinerStore.getState().refined).toBe('done');
    refine.start.mockResolvedValue(status('queued'));
    refine.status.mockResolvedValue(status('queued'));
    await useRefinerStore.getState().start({ prompt: 'y' });
    let answerCancel: (value: Status<RefineRequest, RefineResult>) => void = () => undefined;
    refine.cancel.mockImplementation(() => new Promise<Status<RefineRequest, RefineResult>>((resolve) => { answerCancel = resolve; }));
    const cancelling = useRefinerStore.getState().cancel();
    useRefinerStore.getState().dismiss();
    answerCancel(status('cancelled'));
    await cancelling;
    expect(useRefinerStore.getState().status).toBeNull();
  });

  it('keeps following a run whose cancel was refused', async () => {
    refine.start.mockResolvedValue(status('running'));
    refine.status.mockResolvedValueOnce(status('running')).mockResolvedValueOnce(status('succeeded', result('done', false)));
    await useRefinerStore.getState().start({ prompt: 'x' });
    refine.cancel.mockRejectedValue(new Error('the studio did not answer in time'));
    await useRefinerStore.getState().cancel();
    expect(useRefinerStore.getState().error).toBe('the studio did not answer in time');
    await vi.advanceTimersByTimeAsync(POLL_MS.refine);
    expect(useRefinerStore.getState().refined).toBe('done');
  });

  it('keeps following a run whose cancel was acknowledged while still active', async () => {
    refine.start.mockResolvedValue(status('running'));
    refine.status.mockResolvedValueOnce(status('running')).mockResolvedValueOnce(status('cancelled'));
    await useRefinerStore.getState().start({ prompt: 'x' });
    refine.cancel.mockResolvedValue(status('running'));
    await useRefinerStore.getState().cancel();
    expect(useRefinerStore.getState().status?.state).toBe('running');
    await vi.advanceTimersByTimeAsync(POLL_MS.refine);
    expect(useRefinerStore.getState().status?.state).toBe('cancelled');
  });
});
