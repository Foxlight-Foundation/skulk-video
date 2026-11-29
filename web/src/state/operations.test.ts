import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { RenderRequest, RenderResult, Status, StudioClient } from '../api';
import { createOperationsStore, isActive, isCancellable, POLL_MS } from './operations';

type Row = Status<RenderRequest, RenderResult>;

const takes = { list: vi.fn(), remove: vi.fn(), keep: vi.fn() };

const row = (overrides: Partial<Row>): Row => ({
  operation_id: 'op',
  state: 'succeeded',
  submission: 'accepted',
  submitted_at: 1,
  updated_at: 1,
  stale: false,
  input_digest: 'd',
  ...overrides,
});

const fakeRoute = () => ({
  list: vi.fn(),
  status: vi.fn(),
  start: vi.fn(),
  cancel: vi.fn(),
  plan: vi.fn(),
  log: vi.fn(),
});

describe('operations store', () => {
  let render: ReturnType<typeof fakeRoute>;
  beforeEach(() => {
    render = fakeRoute();
    setClient({ render, takes } as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
    vi.useRealTimers();
  });

  it('knows which rows are still going', () => {
    expect(isActive(row({ state: 'queued' }))).toBe(true);
    expect(isActive(row({ state: 'running' }))).toBe(true);
    expect(isActive(row({ state: 'interrupted', submission: 'accepted' }))).toBe(true);
    expect(isActive(row({ state: 'interrupted', submission: 'uncertain' }))).toBe(false);
    expect(isActive(row({ state: 'succeeded' }))).toBe(false);
    expect(isCancellable(row({ state: 'failed' }))).toBe(false);
  });

  it('walks the pages newest first and hydrates rows that lack their record once', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list
      .mockResolvedValueOnce({ operations: [row({ operation_id: 'b', state: 'running' }), row({ operation_id: 'a' })], next_offset: 16, active: 1, outstanding: 0 })
      .mockResolvedValueOnce({ operations: [row({ operation_id: 'z' })], next_offset: null, active: 1, outstanding: 0 });
    // The running row has no result yet; the child answers it on the next hydration.
    let bAnswered = 0;
    render.status.mockImplementation((id: string) => {
      const running = id === 'b' && bAnswered++ === 0;
      return Promise.resolve(row({ operation_id: id, state: running ? 'running' : 'succeeded', input: { prompt: id }, result: running ? null : ({ job_id: id } as RenderResult) }));
    });
    await store.getState().refresh();
    expect(render.list).toHaveBeenCalledTimes(2);
    expect(render.list).toHaveBeenLastCalledWith(16);
    expect(store.getState().rows.map((known) => known.operation_id)).toEqual(['b', 'a', 'z']);
    expect(render.status).toHaveBeenCalledTimes(3);
    expect(store.getState().rows[1]?.result).toEqual({ job_id: 'a' });
    expect(store.getState().active).toBe(1);
    // A second refresh reuses the records: only the listing is fetched again.
    render.list.mockResolvedValueOnce({ operations: [row({ operation_id: 'b', state: 'succeeded' }), row({ operation_id: 'a' }), row({ operation_id: 'z' })], next_offset: null, active: 0, outstanding: 0 });
    await store.getState().refresh();
    expect(render.status).toHaveBeenCalledTimes(4);
    expect(store.getState().rows[0]?.state).toBe('succeeded');
    expect(store.getState().rows[0]?.result).toEqual({ job_id: 'b' });
  });

  it('records a start with its input and a cancel with the child answer', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.start.mockResolvedValue(row({ operation_id: 'n', state: 'queued' }));
    const started = await store.getState().start({ prompt: 'a red fox' }, 'n');
    expect(render.start).toHaveBeenCalledWith({ prompt: 'a red fox' }, 'n');
    expect(started.input).toEqual({ prompt: 'a red fox' });
    expect(store.getState().rows[0]?.operation_id).toBe('n');
    render.cancel.mockResolvedValue(row({ operation_id: 'n', state: 'cancelled' }));
    await store.getState().cancel('n');
    expect(store.getState().rows[0]?.state).toBe('cancelled');
    expect(store.getState().rows[0]?.input).toEqual({ prompt: 'a red fox' });
  });

  it('keeps a refusal as the error and stays usable', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list.mockRejectedValueOnce(new Error('the studio did not answer in time'));
    await store.getState().refresh();
    expect(store.getState().error).toBe('the studio did not answer in time');
    expect(store.getState().loading).toBe(false);
  });

  it('polls on the cadence while a row is active and stops itself after', async () => {
    vi.useFakeTimers();
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.status.mockImplementation((id: string) => Promise.resolve(row({ operation_id: id, state: 'running', input: { prompt: 'x' } })));
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'r', state: 'running' })], next_offset: null, active: 1, outstanding: 0 });
    store.getState().startPolling();
    await vi.advanceTimersByTimeAsync(0);
    expect(render.list).toHaveBeenCalledTimes(1);
    expect(store.getState().polling).toBe(true);
    await vi.advanceTimersByTimeAsync(POLL_MS.render);
    expect(render.list).toHaveBeenCalledTimes(2);
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'r', state: 'succeeded', result: { job_id: 'r' } as RenderResult })], next_offset: null, active: 0, outstanding: 0 });
    render.status.mockImplementation((id: string) => Promise.resolve(row({ operation_id: id, state: 'succeeded', input: { prompt: 'x' }, result: { job_id: id } as RenderResult })));
    await vi.advanceTimersByTimeAsync(POLL_MS.render);
    expect(store.getState().polling).toBe(false);
    await vi.advanceTimersByTimeAsync(POLL_MS.render * 2);
    expect(render.list).toHaveBeenCalledTimes(3);
  });

  it('stops polling on request', async () => {
    vi.useFakeTimers();
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'r', state: 'queued', input: { prompt: 'x' } })], next_offset: null, active: 1, outstanding: 0 });
    store.getState().startPolling();
    await vi.advanceTimersByTimeAsync(0);
    store.getState().stopPolling();
    await vi.advanceTimersByTimeAsync(POLL_MS.render * 3);
    expect(render.list).toHaveBeenCalledTimes(1);
    expect(store.getState().polling).toBe(false);
  });

  it('keeps what it knows when a status omits the input or the result', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.start.mockResolvedValue(row({ operation_id: 'big', state: 'queued' }));
    await store.getState().start({ prompt: 'a very long prompt' }, 'big');
    render.status.mockResolvedValue(row({ operation_id: 'big', state: 'running', input: null }));
    const hydrated = await store.getState().hydrate('big');
    expect(hydrated?.input).toEqual({ prompt: 'a very long prompt' });
    expect(store.getState().rows[0]?.input).toEqual({ prompt: 'a very long prompt' });
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'big', state: 'running' })], next_offset: null, active: 1, outstanding: 0 });
    await store.getState().refresh();
    expect(render.status).toHaveBeenCalledTimes(1);
  });

  it('keeps polling while the child counts an active operation beyond the fetched depth', async () => {
    vi.useFakeTimers();
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'old', input: { prompt: 'x' }, result: { job_id: 'old' } as RenderResult })], next_offset: null, active: 1, outstanding: 0 });
    store.getState().startPolling();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(POLL_MS.render);
    expect(render.list).toHaveBeenCalledTimes(2);
    expect(store.getState().polling).toBe(true);
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'old', input: { prompt: 'x' }, result: { job_id: 'old' } as RenderResult })], next_offset: null, active: 0, outstanding: 1 });
    await vi.advanceTimersByTimeAsync(POLL_MS.render);
    expect(store.getState().polling).toBe(true);
    store.getState().stopPolling();
  });

  it('asks once for a row whose input the child omits, and again when it succeeds without a result', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'huge', state: 'running' })], next_offset: null, active: 1, outstanding: 0 });
    render.status.mockResolvedValue(row({ operation_id: 'huge', state: 'running', input: null, result: null }));
    await store.getState().refresh();
    await store.getState().refresh();
    expect(render.status).toHaveBeenCalledTimes(1);
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'huge', state: 'succeeded' })], next_offset: null, active: 0, outstanding: 0 });
    render.status.mockResolvedValue(row({ operation_id: 'huge', state: 'succeeded', input: null, result: { job_id: 'huge' } as RenderResult }));
    await store.getState().refresh();
    await store.getState().refresh();
    expect(render.status).toHaveBeenCalledTimes(2);
    expect(store.getState().rows[0]?.result).toEqual({ job_id: 'huge' });
  });

  it('follows a batch across the listing edge and flags one it cannot finish', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.status.mockImplementation((id: string) => Promise.resolve(row({ operation_id: id, input: { prompt: 'x', batch: id.startsWith('s') ? 'sweep' : null }, result: { job_id: id } as RenderResult })));
    const page = (ids: string[], next: number | null) => ({ operations: ids.map((id) => row({ operation_id: id })), next_offset: next, active: 0, outstanding: 0 });
    render.list
      .mockResolvedValueOnce(page(['n1'], 16))
      .mockResolvedValueOnce(page(['n2'], 32))
      .mockResolvedValueOnce(page(['n3'], 48))
      .mockResolvedValueOnce(page(['s1'], 64))
      .mockResolvedValueOnce(page(['s2'], 80))
      .mockResolvedValueOnce(page(['s3', 'o1'], 96));
    await store.getState().refresh();
    expect(render.list).toHaveBeenCalledTimes(6);
    expect(store.getState().partialBatch).toBeNull();
    // Hydrated rows keep their records; the next refresh sees the batch still open at the edge.
    render.list
      .mockResolvedValueOnce(page(['n1'], 16))
      .mockResolvedValueOnce(page(['n2'], 32))
      .mockResolvedValueOnce(page(['n3'], 48))
      .mockResolvedValueOnce(page(['s1'], 64))
      .mockResolvedValueOnce(page(['s2'], 80))
      .mockResolvedValueOnce(page(['s3'], 96));
    await store.getState().refresh();
    expect(store.getState().partialBatch).toBe('sweep');
  });

  it('says when its rows are settled', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'a' })], next_offset: null, active: 0, outstanding: 0 });
    render.status.mockRejectedValueOnce(new Error('gone')).mockResolvedValue(row({ operation_id: 'a', input: { prompt: 'x' }, result: { job_id: 'a' } as RenderResult }));
    await store.getState().refresh();
    expect(store.getState().settled).toBe(false);
    await store.getState().refresh();
    expect(store.getState().settled).toBe(true);
  });

  it('resumes polling when a start returns an active row after the poller went idle', async () => {
    vi.useFakeTimers();
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list.mockResolvedValue({ operations: [], next_offset: null, active: 0, outstanding: 0 });
    store.getState().startPolling();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.getState().polling).toBe(false);
    render.start.mockResolvedValue(row({ operation_id: 'n', state: 'queued' }));
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'n', state: 'running' })], next_offset: null, active: 1, outstanding: 0 });
    render.status.mockResolvedValue(row({ operation_id: 'n', state: 'running', input: { prompt: 'x' } }));
    await store.getState().start({ prompt: 'x' }, 'n');
    expect(store.getState().polling).toBe(true);
    await vi.advanceTimersByTimeAsync(POLL_MS.render);
    expect(render.list).toHaveBeenCalledTimes(2);
    store.getState().stopPolling();
  });

  it('tries again on the cadence when a listing fails while polling', async () => {
    vi.useFakeTimers();
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list.mockRejectedValueOnce(new Error('the studio did not answer in time')).mockResolvedValue({ operations: [], next_offset: null, active: 0, outstanding: 0 });
    store.getState().startPolling();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.getState().error).toBe('the studio did not answer in time');
    expect(store.getState().polling).toBe(true);
    await vi.advanceTimersByTimeAsync(POLL_MS.render);
    expect(render.list).toHaveBeenCalledTimes(2);
    expect(store.getState().error).toBeNull();
    expect(store.getState().polling).toBe(false);
  });

  it('keeps polling while a row could not be hydrated', async () => {
    vi.useFakeTimers();
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'done' })], next_offset: null, active: 0, outstanding: 0 });
    render.status.mockRejectedValueOnce(new Error('the studio did not answer in time')).mockResolvedValue(row({ operation_id: 'done', input: { prompt: 'x' }, result: { job_id: 'done' } as RenderResult }));
    store.getState().startPolling();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.getState().polling).toBe(true);
    await vi.advanceTimersByTimeAsync(POLL_MS.render);
    expect(render.status).toHaveBeenCalledTimes(2);
    expect(store.getState().rows[0]?.result).toEqual({ job_id: 'done' });
    expect(store.getState().polling).toBe(false);
  });

  it('keeps a row started while a listing was in flight', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    let answer: (value: unknown) => void = () => undefined;
    render.list.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    render.start.mockResolvedValue(row({ operation_id: 'new', state: 'queued' }));
    const listing = store.getState().refresh();
    await store.getState().start({ prompt: 'x' }, 'new');
    answer({ operations: [row({ operation_id: 'old', input: { prompt: 'o' }, result: { job_id: 'old' } as RenderResult })], next_offset: null, active: 0, outstanding: 0 });
    await listing;
    expect(store.getState().rows.map((known) => known.operation_id)).toEqual(['new', 'old']);
  });

  it('lets only the newest listing publish, so an older answer cannot revive a settled row', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    const answers: ((value: unknown) => void)[] = [];
    render.list.mockImplementation(() => new Promise((resolve) => { answers.push(resolve); }));
    render.status.mockResolvedValue(row({ operation_id: 'a', state: 'succeeded', input: { prompt: 'o' }, result: { job_id: 'a' } as RenderResult }));
    store.setState({ polling: true });
    const older = store.getState().refresh();
    const newer = store.getState().refresh();
    answers[1]?.({ operations: [row({ operation_id: 'a', state: 'succeeded', input: { prompt: 'o' }, result: { job_id: 'a' } as RenderResult })], next_offset: null, active: 0, outstanding: 0 });
    await newer;
    expect(store.getState().polling).toBe(false);
    answers[0]?.({ operations: [row({ operation_id: 'a', state: 'running', input: { prompt: 'o' } })], next_offset: null, active: 1, outstanding: 0 });
    await older;
    expect(store.getState().rows[0]?.state).toBe('succeeded');
    expect(store.getState().active).toBe(0);
    expect(store.getState().polling).toBe(false);
  });

  it('does not install a record fetched for an older listing over a newer one', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    const running = row({ operation_id: 'a', state: 'running', input: { prompt: 'o' } });
    const done = row({ operation_id: 'a', state: 'succeeded', input: { prompt: 'o' }, result: { job_id: 'a' } as RenderResult });
    render.list.mockResolvedValueOnce({ operations: [running], next_offset: null, active: 1, outstanding: 0 });
    let answerOlder: (value: unknown) => void = () => undefined;
    render.status.mockImplementationOnce(() => new Promise((resolve) => { answerOlder = resolve; }));
    store.setState({ polling: true });
    const older = store.getState().refresh();
    await vi.waitFor(() => {
      expect(render.status).toHaveBeenCalledTimes(1);
    });
    render.list.mockResolvedValueOnce({ operations: [done], next_offset: null, active: 0, outstanding: 0 });
    render.status.mockResolvedValueOnce(done);
    await store.getState().refresh();
    expect(store.getState().polling).toBe(false);
    answerOlder(running);
    await older;
    expect(store.getState().rows[0]?.state).toBe('succeeded');
    expect(store.getState().polling).toBe(false);
  });

  it('keeps a deleted take out of the listing, however it is asked for', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    takes.remove.mockResolvedValue({ kept: [], deleted: ['a'] });
    store.setState({ rows: [row({ operation_id: 'a', state: 'succeeded' })] });
    await store.getState().remove('a');
    expect(store.getState().rows).toHaveLength(0);
    // A later listing does not bring it back.
    render.list.mockResolvedValue({ operations: [row({ operation_id: 'a', state: 'succeeded' })], next_offset: null, active: 0, outstanding: 0 });
    render.status.mockResolvedValue(row({ operation_id: 'a', state: 'succeeded' }));
    await store.getState().refresh();
    expect(store.getState().rows).toHaveLength(0);
    // Nor does a view asking the child after it.
    expect(await store.getState().hydrate('a')).toBeNull();
    expect(store.getState().rows).toHaveLength(0);
  });

  it('records the takes this session asked to keep', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    takes.keep.mockResolvedValue({ kept: ['a'], deleted: [] });
    await store.getState().keep('a', true);
    expect(store.getState().kept.has('a')).toBe(true);
    takes.keep.mockResolvedValue({ kept: [], deleted: [] });
    await store.getState().keep('a', false);
    expect(store.getState().kept.has('a')).toBe(false);
  });

  it('seeds the marks a previous session left, so a deleted take stays gone', async () => {
    const store = createOperationsStore<RenderRequest, RenderResult>('render');
    takes.list.mockResolvedValue({ kept: ['b'], deleted: ['a'] });
    await store.getState().marks();
    expect(store.getState().kept.has('b')).toBe(true);
    render.list.mockResolvedValue({
      operations: [row({ operation_id: 'a', state: 'succeeded' }), row({ operation_id: 'b', state: 'succeeded' })],
      next_offset: null,
      active: 0,
      outstanding: 0,
    });
    render.status.mockResolvedValue(row({ operation_id: 'b', state: 'succeeded' }));
    await store.getState().refresh();
    expect(store.getState().rows.map((known) => known.operation_id)).toEqual(['b']);
  });
});
