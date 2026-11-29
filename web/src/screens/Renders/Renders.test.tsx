import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../../api/instance';
import type { RenderRequest, RenderResult, Status, StudioClient } from '../../api';
import { useComposerStore, useNoticesStore, useRenderStore, useSessionStore } from '../../state';
import { renderWithTheme } from '../../test/render';
import { Renders } from './Renders';

const now = Math.floor(Date.now() / 1000);
const row = (id: string, state: Status<RenderRequest, RenderResult>['state'], input: RenderRequest, submitted = now, result?: Partial<RenderResult>): Status<RenderRequest, RenderResult> => ({
  operation_id: id,
  state,
  submission: 'accepted',
  submitted_at: submitted,
  updated_at: submitted,
  stale: false,
  input_digest: 'd',
  input,
  ...(result === undefined ? {} : { result: { job_id: id, video_path: `renders/${id}.mp4`, thumbnail_path: `renders/${id}.jpg`, sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46, ...result } }),
});

describe('Renders', () => {
  it('starts a fresh draft from the new-render tile instead of reopening the previous shot', async () => {
    useComposerStore.getState().load({ prompt: 'Previous shot', model: 'ltx', seed: 7 }, []);
    renderWithTheme(<Renders />);
    const user = userEvent.setup();
    // The draft holds a prompt, so the tile asks once before discarding it.
    await user.click(screen.getByRole('button', { name: '+ New render' }));
    expect(useComposerStore.getState().prompt).toBe('Previous shot');
    await user.click(screen.getByRole('button', { name: 'Discard draft? Press again' }));
    expect(useComposerStore.getState()).toMatchObject({ prompt: '', model: 'ltx', seed: null });
    expect(useSessionStore.getState().view).toBe(useSessionStore.getState().workspace);
  });
  // A start resumes polling; the listing answers with the rows as they stand
  // and the status with the row itself, so a poll during a test settles.
  const client = {
    render: {
      cancel: vi.fn(),
      start: vi.fn(),
      list: vi.fn().mockImplementation(() => Promise.resolve({ operations: useRenderStore.getState().rows, next_offset: null, active: useRenderStore.getState().rows.filter((known) => known.state === 'queued' || known.state === 'running').length, outstanding: 0 })),
      status: vi.fn().mockImplementation((id: string) => Promise.resolve(useRenderStore.getState().rows.find((known) => known.operation_id === id))),
    },
    plan: vi.fn(), readiness: vi.fn().mockResolvedValue({ ready: true, api_reachable: true }), media: { render: (path: string) => new URL(`http://127.0.0.1:1/s/t/media/renders/${path.split('/').pop() ?? ''}`) } };
  beforeEach(() => {
    useSessionStore.setState({ view: 'renders', selectedRenderId: null });
    useRenderStore.setState({
      partialBatch: null,
      settled: true,
      rows: [
        row('s3', 'running', { prompt: 'sweep', model: 'h3', seed: 9, batch: 'b1' }, now - 10),
        row('s2', 'succeeded', { prompt: 'sweep', model: 'h3', seed: 8, batch: 'b1' }, now - 20, { total_generation_time: 120 }),
        row('s1', 'succeeded', { prompt: 'sweep', model: 'h3', seed: 7, batch: 'b1' }, now - 30, { total_generation_time: 120 }),
        row('t1', 'failed', { prompt: 'solo', seed: 3 }, now - 40),
        row('old', 'succeeded', { prompt: 'yesterday', seed: 1 }, now - 86400 * 2, { total_generation_time: 60 }),
      ],
    });
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('deletes a take from its tile, asked once, and the tile leaves', async () => {
    const user = userEvent.setup();
    const remove = vi.fn().mockResolvedValue({ kept: [], deleted: ['gone'] });
    (client as { takes?: unknown }).takes = { list: vi.fn(), keep: vi.fn(), remove };
    useRenderStore.setState({
      rows: [row('gone', 'succeeded', { prompt: 'Rain', seed: 3 }, now, { seconds: 4.5 })],
      kept: new Set<string>(),
      forgotten: new Set<string>(),
    });
    renderWithTheme(<Renders />);
    await user.click(screen.getByRole('button', { name: /^Delete take/ }));
    expect(remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /^Delete take .* for good$/ }));
    expect(remove).toHaveBeenCalledWith('gone');
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /^Open take/ })).toBeNull();
    });
  });

  it('groups a sweep as one section and single takes by day, with the fleet time in the head', () => {
    renderWithTheme(<Renders />);
    expect(screen.getByRole('heading', { name: 'Renders' })).toBeInTheDocument();
    expect(screen.getByText('5 takes · 1 sweeps · 5 min on fleet')).toBeInTheDocument();
    expect(screen.getByText('Sweep · 3 takes')).toBeInTheDocument();
    expect(screen.getByText(/seeds 7 to 9/)).toBeInTheDocument();
    expect(screen.getByText('today')).toBeInTheDocument();
    expect(screen.getAllByText('1 takes')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Cancel remaining' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ New render' })).toBeInTheDocument();
  });

  it('filters and opens a take', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Renders />);
    await user.click(screen.getByRole('radio', { name: 'Failed' }));
    expect(screen.queryByText('Sweep · 3 takes')).toBeNull();
    expect(screen.getByText('take · seed 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open take · seed 3' }));
    expect(useSessionStore.getState().view).toBe('detail');
    expect(useSessionStore.getState().selectedRenderId).toBe('t1');
    await user.click(screen.getByRole('radio', { name: 'Running' }));
    expect(screen.getByText(/take · seed 9/)).toBeInTheDocument();
  });

  it('keeps a sweep a sweep when the filter leaves one member of it', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Renders />);
    await user.click(screen.getByRole('radio', { name: 'Running' }));
    expect(screen.getByText('Sweep · 1 takes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel remaining' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Render sweep again' })).toBeInTheDocument();
    expect(screen.queryByText(/take · seed 3/)).toBeNull();
  });

  it('cancels what remains of the whole sweep, whatever the filter shows, and waits for hydration', async () => {
    const user = userEvent.setup();
    client.render.cancel.mockResolvedValue(row('s3', 'cancelled', { prompt: 'sweep', model: 'h3', seed: 9, batch: 'b1' }));
    renderWithTheme(<Renders />);
    await user.click(screen.getByRole('radio', { name: 'Succeeded' }));
    act(() => {
      useRenderStore.setState({ settled: false });
    });
    expect(screen.getByRole('button', { name: 'Cancel remaining' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Render sweep again' })).toBeDisabled();
    act(() => {
      useRenderStore.setState({ settled: true });
    });
    await user.click(screen.getByRole('button', { name: 'Cancel remaining' }));
    expect(client.render.cancel).toHaveBeenCalledWith('s3');
    expect(client.render.cancel).toHaveBeenCalledTimes(1);
    // Nothing of the sweep is active any more, so there is nothing left to cancel.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Cancel remaining' })).toBeNull();
    });
  });

  it('reruns the whole sweep whatever the filter shows, and not while partial', async () => {
    const user = userEvent.setup();
    client.plan.mockImplementation((input: RenderRequest) => Promise.resolve({ plan_digest: 'p'.repeat(64), model: 'h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: input.seed ?? null, audio: true, render_host: 'kite6' }));
    client.render.start.mockImplementation((input: RenderRequest, id: string) => Promise.resolve(row(id, 'queued', input)));
    renderWithTheme(<Renders />);
    await user.click(screen.getByRole('radio', { name: 'Succeeded' }));
    await user.click(screen.getByRole('button', { name: 'Render sweep again' }));
    await waitFor(() => {
      expect(client.render.start).toHaveBeenCalledTimes(3);
    });
    act(() => {
      useRenderStore.setState({ partialBatch: 'b1' });
    });
    expect(screen.getByRole('button', { name: 'Render sweep again' })).toBeDisabled();
  });

  it('runs one sweep action at a time and tells a refused cancel', async () => {
    const user = userEvent.setup();
    let answer: (row: unknown) => void = () => undefined;
    client.plan.mockImplementation((input: RenderRequest) => Promise.resolve({ plan_digest: 'p'.repeat(64), model: 'h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: input.seed ?? null, audio: true, render_host: 'kite6' }));
    // The first start waits on the test; the rest of the sweep answers at once.
    client.render.start.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; })).mockImplementation((input: RenderRequest, id: string) => Promise.resolve(row(id, 'queued', input)));
    renderWithTheme(<Renders />);
    await user.click(screen.getByRole('button', { name: 'Render sweep again' }));
    expect(screen.getByRole('button', { name: 'Render sweep again' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel remaining' })).toBeDisabled();
    answer({ operation_id: 'n1', state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    // The rerun is a second sweep with its own actions; the first of each pair is the newer sweep's.
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Cancel remaining' })[0]).toBeEnabled();
    });
    // Whichever sweep's action is first, every cancel is refused here.
    client.render.cancel.mockImplementation(() => Promise.reject(new Error('the take already finished')));
    await user.click(screen.getAllByRole('button', { name: 'Cancel remaining' })[0] as HTMLElement);
    await waitFor(() => {
      expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('the take already finished');
    });
    // The lock releases after the refusal is told.
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Cancel remaining' })[0]).toBeEnabled();
    });
  });

  it('gives queued, cancelled and unconfirmed takes their own words', () => {
    useRenderStore.setState({
      rows: [
        row('q1', 'queued', { prompt: 'x', seed: 1 }),
        row('c1', 'cancelled', { prompt: 'x', seed: 2 }),
        { ...row('u1', 'interrupted', { prompt: 'x', seed: 3 }), submission: 'uncertain', error: 'backend submission uncertain' },
      ],
      listedAt: 1,
    });
    renderWithTheme(<Renders />);
    // A queued take is not yet rendering; a cancelled one is not a failure.
    expect(screen.getByText('queued')).toBeInTheDocument();
    expect(screen.queryByText('rendering')).toBeNull();
    expect(screen.getByText('cancelled')).toBeInTheDocument();
    expect(screen.getByText('may not have started')).toBeInTheDocument();
    expect(screen.queryByText('backend submission uncertain')).toBeNull();
  });

  it('says it is reading before the first listing, and offers a retry when it fails', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({ rows: [], listedAt: null, error: null });
    const { unmount } = renderWithTheme(<Renders />);
    expect(screen.getByText('Reading the renders')).toBeInTheDocument();
    expect(screen.queryByText('Nothing rendered yet')).toBeNull();
    unmount();
    const original = useRenderStore.getState().refresh;
    const refresh = vi.fn().mockResolvedValue(undefined);
    useRenderStore.setState({ rows: [], listedAt: null, error: 'the studio did not answer', refresh });
    renderWithTheme(<Renders />);
    expect(screen.getByText('The renders could not be read')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalled();
    useRenderStore.setState({ refresh: original });
  });
});
