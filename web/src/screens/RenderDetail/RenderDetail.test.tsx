import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../../api/instance';
import type { RenderRequest, RenderResult, Status, StudioClient } from '../../api';
import { LTX_ARRIVED_AT, useAssetsStore, useComposerStore, useEstimatesStore, useNoticesStore, useReadinessStore, useRenderStore, useSessionStore } from '../../state';
import { startNewRender } from '../../state/new-render';
import { renderWithTheme } from '../../test/render';
import { RenderDetail } from './RenderDetail';

const take: Status<RenderRequest, RenderResult> = {
  operation_id: 'r2',
  state: 'succeeded',
  submission: 'accepted',
  submitted_at: 100,
  updated_at: 221,
  finished_at: 221,
  stale: false,
  input_digest: 'd',
  input: { prompt: 'integrated_multimodal_description: A red fox trots.\noverall_soundscape: Wind.', seed: 7, plan_digest: 'p'.repeat(64), seconds: 4, aspect_ratio: '16:9', steps: 4 },
  result: { job_id: 'j', video_path: 'renders/r2.mp4', thumbnail_path: 'renders/r2.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46, audio_channels: 2, audio_sample_rate: 32000, total_generation_time: 121 },
};

describe('RenderDetail', () => {
  const client = {
    render: { start: vi.fn(), status: vi.fn(), cancel: vi.fn() },
    plan: vi.fn(),
    takes: { list: vi.fn(), remove: vi.fn(), keep: vi.fn() },
    assets: { take: vi.fn(), upload: vi.fn(), label: vi.fn() },
    readiness: vi.fn().mockResolvedValue({ ready: true, api_reachable: true }),
    media: { render: (path: string) => new URL(`http://127.0.0.1:1/s/t/media/renders/${path.split('/').pop() ?? ''}`), asset: (sha: string) => new URL(`http://127.0.0.1:1/s/t/media/assets/${sha}`) },
  };
  beforeEach(() => {
    useSessionStore.setState({ view: 'detail', workspace: 'graph', selectedRenderId: 'r2' });
    useRenderStore.setState({
      rows: [take, { ...take, operation_id: 'r1', submitted_at: 50, input: { prompt: 'older', seed: 3 } }],
      kept: new Set<string>(),
      forgotten: new Set<string>(),
    });
    useAssetsStore.setState({ assets: [] });
    useComposerStore.getState().reset();
    client.render.start.mockReset();
    client.render.status.mockReset();
    client.takes.list.mockReset();
    client.takes.remove.mockReset();
    client.takes.keep.mockReset();
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
    vi.restoreAllMocks();
  });

  it('plays the take with its facts, prompt, audio and the takes beside it', () => {
    renderWithTheme(<RenderDetail />);
    expect(screen.getByRole('group', { name: 'take · seed 7' })).toBeInTheDocument();
    expect(document.querySelector('video')).toHaveAttribute('src', 'http://127.0.0.1:1/s/t/media/renders/r2.mp4');
    expect(screen.getByText('1344×768 · 24 FPS')).toBeInTheDocument();
    expect(screen.getByText('2 min 01')).toBeInTheDocument();
    expect(screen.getByText('integrated_multimodal_description')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^take · seed 3/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^take · seed 7/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('REFERENCES')).toBeInTheDocument();
  });

  it('downloads, reruns with the same seed, and edits in compose', async () => {
    const user = userEvent.setup();
    let answer: (row: unknown) => void = () => undefined;
    client.render.start.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    // A same-seed rerun plans its recorded request afresh.
    client.plan.mockResolvedValueOnce({ plan_digest: 'n'.repeat(64), model: 'minimax/h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6' });
    renderWithTheme(<RenderDetail />);
    const link = screen.getByRole('link', { name: 'Download' });
    expect(link).toHaveAttribute('href', 'http://127.0.0.1:1/s/t/media/renders/r2.mp4');
    expect(link).toHaveAttribute('download', 'take-seed-7.mp4');
    await user.click(screen.getByRole('button', { name: 'Same seed' }));
    // Both rerun actions wait while one is in flight.
    expect(screen.getByRole('button', { name: 'Same seed' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Render again' })).toBeDisabled();
    await waitFor(() => { expect(client.render.start).toHaveBeenCalled(); });
    answer({ ...take, operation_id: 'again', state: 'queued' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Render again' })).toBeEnabled();
    });
    expect(client.render.start).toHaveBeenCalledTimes(1);
    expect((client.render.start.mock.calls[0]?.[0] as RenderRequest).seed).toBe(7);
    await user.click(screen.getByRole('button', { name: 'Edit in compose' }));
    expect(useComposerStore.getState().prompt).toContain('overall_soundscape');
    expect(useComposerStore.getState().seed).toBe(7);
    // Editing leads to the Compose tab on the operator's workspace.
    expect(useSessionStore.getState().view).toBe('graph');
  });

  it('adds a finished take to the library and the next shot follows it', async () => {
    const user = userEvent.setup();
    const clip = { sha256: 'f'.repeat(64), kind: 'video' as const, media_type: 'video/mp4', size_bytes: 1, added_at: 1, label: 'take r2' };
    client.assets.take.mockResolvedValueOnce({ count: 1, assets: [clip], imported: clip.sha256 });
    useNoticesStore.setState({ notices: [] });
    renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Follow this take' }));
    // Compose opens on the operator's workspace.
    await waitFor(() => {
      expect(useSessionStore.getState().view).toBe('graph');
    });
    expect(client.assets.take).toHaveBeenCalledWith('r2');
    expect(useComposerStore.getState().references).toEqual([{ role: 'control', sha256: clip.sha256, label: 'take r2', kind: 'video' }]);
    expect(useAssetsStore.getState().assets).toEqual([clip]);
    expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('the next shot follows this take');
  });

  it('keeps a new draft when an earlier follow action finishes', async () => {
    const user = userEvent.setup();
    const clip = { sha256: 'f'.repeat(64), kind: 'video' as const, media_type: 'video/mp4', size_bytes: 1, added_at: 1 };
    let finish: (report: unknown) => void = () => undefined;
    client.assets.take.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const view = renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Follow this take' }));
    startNewRender();
    view.unmount();
    useComposerStore.getState().setPrompt('A new shot');
    useSessionStore.getState().showView('library');
    finish({ count: 1, assets: [clip], imported: clip.sha256 });
    await waitFor(() => { expect(useAssetsStore.getState().assets).toEqual([clip]); });
    expect(useComposerStore.getState().prompt).toBe('A new shot');
    expect(useComposerStore.getState().references).toEqual([]);
    expect(useSessionStore.getState().view).toBe('library');
  });

  it('stays on the take and says why when the library refuses it', async () => {
    const user = userEvent.setup();
    client.assets.take.mockRejectedValueOnce(new Error('the take is gone'));
    useNoticesStore.setState({ notices: [] });
    renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Follow this take' }));
    await waitFor(() => {
      expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('the take is gone');
    });
    expect(useSessionStore.getState().view).toBe('detail');
    expect(useComposerStore.getState().references).toEqual([]);
  });

  it('offers a region only where the card carries a ControlNet', () => {
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'h3', engines: [] } });
    const { unmount } = renderWithTheme(<RenderDetail />);
    expect(screen.queryByRole('button', { name: 'Regenerate a region' })).toBeNull();
    unmount();
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'h3', engines: [{ model: 'h3', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, default_control_strength: 1 }] } });
    renderWithTheme(<RenderDetail />);
    expect(screen.getByRole('button', { name: 'Regenerate a region' })).toBeInTheDocument();
  });

  it('offers a region by the take’s own mode', () => {
    // The card derives a guide for reference renders only and publishes no default strength.
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'h3', engines: [{ model: 'h3', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, guides: [{ kind: 'pose', modes: ['ref2va'] }] }] } });
    const { unmount } = renderWithTheme(<RenderDetail />);
    expect(screen.queryByRole('button', { name: 'Regenerate a region' })).toBeNull();
    unmount();
    useRenderStore.setState({ rows: [{ ...take, input: { ...take.input, prompt: 'a fox', mode: 'ref2va' } }] });
    renderWithTheme(<RenderDetail />);
    expect(screen.getByRole('button', { name: 'Regenerate a region' })).toBeInTheDocument();
  });

  it('closes the painter when another take is chosen', async () => {
    const user = userEvent.setup();
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'h3', engines: [{ model: 'h3', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, default_control_strength: 1 }] } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Regenerate a region' }));
    expect(screen.getByRole('img', { name: /Region to regenerate/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^take · seed 3/ }));
    expect(screen.queryByRole('img', { name: /Region to regenerate/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Regenerate a region' })).toBeEnabled();
  });

  it('paints a region on the take and the next shot regenerates it', async () => {
    const user = userEvent.setup();
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'h3', engines: [{ model: 'h3', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, default_control_strength: 1 }] } });
    useNoticesStore.setState({ notices: [] });
    const clip = { sha256: 'f'.repeat(64), kind: 'video' as const, media_type: 'video/mp4', size_bytes: 1, added_at: 1, label: 'take r2' };
    const painted = { sha256: 'e'.repeat(64), kind: 'image' as const, media_type: 'image/png', size_bytes: 1, added_at: 2 };
    client.assets.take.mockResolvedValueOnce({ count: 1, assets: [clip], imported: clip.sha256 });
    client.assets.upload.mockResolvedValueOnce({ count: 2, assets: [clip, painted], imported: painted.sha256 });
    client.assets.label.mockResolvedValueOnce({ count: 2, assets: [clip, { ...painted, label: 'region · take' }] });
    // jsdom draws nothing: a context whose one pixel reads as painted.
    const context = {
      beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), fill: vi.fn(), clearRect: vi.fn(), putImageData: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as unknown as CanvasRenderingContext2D);
    HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done: BlobCallback) => {
      done(new Blob(['png'], { type: 'image/png' }));
    });
    vi.stubGlobal('ImageData', class {
      constructor(public data: Uint8ClampedArray) {}
    });
    renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Regenerate a region' }));
    const canvas = screen.getByRole('img', { name: /Region to regenerate/ });
    expect(canvas).toHaveAttribute('width', '1344');
    fireEvent.pointerDown(canvas, { clientX: 1, clientY: 1, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    await user.click(screen.getByRole('button', { name: 'Regenerate this region' }));
    await waitFor(() => {
      expect(useSessionStore.getState().view).toBe('graph');
    });
    vi.unstubAllGlobals();
    expect(client.assets.take).toHaveBeenCalledWith('r2');
    expect(client.assets.label).toHaveBeenCalledWith(painted.sha256, expect.stringMatching(/^region · /));
    const composer = useComposerStore.getState();
    // The take's own request comes back around the region.
    expect(composer.prompt).toBe(take.input?.prompt);
    expect(composer.references.map((reference) => [reference.role, reference.sha256])).toEqual([
      ['source', clip.sha256],
      ['mask', painted.sha256],
    ]);
    expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('the next shot regenerates the painted region');
  });

  it.each(['adopt', 'upload', 'label'] as const)('keeps a new draft when region %s finishes late', async (stage) => {
    const user = userEvent.setup();
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'h3', engines: [{ model: 'h3', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, default_control_strength: 1 }] } });
    useNoticesStore.setState({ notices: [] });
    const clip = { sha256: 'f'.repeat(64), kind: 'video' as const, media_type: 'video/mp4', size_bytes: 1, added_at: 1, label: 'take r2' };
    const painted = { sha256: 'e'.repeat(64), kind: 'image' as const, media_type: 'image/png', size_bytes: 1, added_at: 2 };
    client.assets.take.mockResolvedValueOnce({ count: 1, assets: [clip], imported: clip.sha256 });
    client.assets.upload.mockResolvedValueOnce({ count: 2, assets: [clip, painted], imported: painted.sha256 });
    client.assets.label.mockResolvedValueOnce({ count: 2, assets: [clip, { ...painted, label: 'region · take' }] });
    // jsdom draws nothing: a context whose one pixel reads as painted.
    const context = {
      beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), fill: vi.fn(), clearRect: vi.fn(), putImageData: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as unknown as CanvasRenderingContext2D);
    HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done: BlobCallback) => {
      done(new Blob(['png'], { type: 'image/png' }));
    });
    vi.stubGlobal('ImageData', class {
      constructor(public data: Uint8ClampedArray) {}
    });
    let finish: (report: unknown) => void = () => undefined;
    const pending = new Promise((resolve) => { finish = resolve; });
    const operation = stage === 'adopt' ? client.assets.take : stage === 'upload' ? client.assets.upload : client.assets.label;
    operation.mockReset().mockReturnValueOnce(pending);
    const view = renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Regenerate a region' }));
    const canvas = screen.getByRole('img', { name: /Region to regenerate/ });
    expect(canvas).toHaveAttribute('width', '1344');
    fireEvent.pointerDown(canvas, { clientX: 1, clientY: 1, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    await user.click(screen.getByRole('button', { name: 'Regenerate this region' }));
    await waitFor(() => { expect(operation).toHaveBeenCalledTimes(1); });
    startNewRender();
    view.unmount();
    useComposerStore.getState().setPrompt('A new shot');
    useSessionStore.getState().showView('library');
    finish(stage === 'adopt'
      ? { count: 1, assets: [clip], imported: clip.sha256 }
      : { count: 2, assets: [clip, { ...painted, label: 'finished' }], imported: painted.sha256 });
    await waitFor(() => { expect(useAssetsStore.getState().assets.at(-1)?.sha256).toBe(stage === 'adopt' ? clip.sha256 : painted.sha256); });
    vi.unstubAllGlobals();
    expect(useComposerStore.getState().prompt).toBe('A new shot');
    expect(useComposerStore.getState().references).toEqual([]);
    expect(useSessionStore.getState().view).toBe('library');
  });

  it('asks the child for a take it does not hold and says when it is gone', async () => {
    useSessionStore.setState({ selectedRenderId: 'lost' });
    client.render.status.mockRejectedValue(new Error('unknown operation'));
    renderWithTheme(<RenderDetail />);
    expect(await screen.findByText('That take is gone')).toBeInTheDocument();
    expect(client.render.status).toHaveBeenCalledWith('lost');
  });

  it('asks the child once for a take whose input it omits, and keeps Cancel on an interrupted accepted take', async () => {
    useRenderStore.setState({ rows: [{ ...take, operation_id: 'far', input: undefined, state: 'interrupted', submission: 'accepted' }] });
    useSessionStore.setState({ selectedRenderId: 'far' });
    client.render.status.mockResolvedValue({ ...take, operation_id: 'far', input: null, state: 'interrupted', submission: 'accepted' });
    renderWithTheme(<RenderDetail />);
    await waitFor(() => {
      expect(client.render.status).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(client.render.status).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Render again' })).toBeNull();
  });

  it('gives the player the take\'s real channel count and the new controls', () => {
    renderWithTheme(<RenderDetail />);
    // The mark comes from the render, not from the player's own assumption.
    expect(screen.getByLabelText('Stereo')).toHaveTextContent('2CH');
    expect(screen.getByRole('button', { name: /mute/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /fullscreen/i })).toBeInTheDocument();
  });

  it('asks once before deleting a take, then leaves the gallery without it', async () => {
    const user = userEvent.setup();
    client.takes.remove.mockResolvedValue({ kept: [], deleted: ['r2'] });
    renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Delete take · seed 7' }));
    // Nothing is gone yet: the second press is the confirmation.
    expect(client.takes.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete take · seed 7 for good' }));
    await waitFor(() => {
      expect(client.takes.remove).toHaveBeenCalledWith('r2');
    });
    expect(useRenderStore.getState().rows.some((row) => row.operation_id === 'r2')).toBe(false);
    expect(useSessionStore.getState().view).toBe('renders');
  });

  it('disarms the delete confirmation when another take is opened', async () => {
    const user = userEvent.setup();
    renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Delete take · seed 7' }));
    expect(screen.getByRole('button', { name: 'Delete take · seed 7 for good' })).toBeInTheDocument();
    // A trip to the take beside it and back leaves the control unarmed, so
    // the next press asks again rather than deleting.
    await user.click(screen.getByRole('button', { name: /^take · seed 3/ }));
    await user.click(screen.getByRole('button', { name: /^take · seed 7/ }));
    expect(screen.getByRole('button', { name: 'Delete take · seed 7' })).toBeInTheDocument();
    expect(client.takes.remove).not.toHaveBeenCalled();
  });

  it('keeps a take from the pruning, and says so', async () => {
    const user = userEvent.setup();
    client.takes.keep.mockResolvedValue({ kept: ['r2'], deleted: [] });
    renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() => {
      // The label is the state: a kept take offers to release it.
      expect(screen.getByRole('button', { name: 'Kept' })).toBeInTheDocument();
    });
    expect(client.takes.keep).toHaveBeenCalledWith('r2', true);
  });

  it('shows a running take\'s progress and time left, and says when a cancel is refused', async () => {
    const user = userEvent.setup();
    const running: Status<RenderRequest, RenderResult> = { ...take, operation_id: 'run', state: 'running', progress: 0.5, stage: 'sampling', finished_at: null, result: null };
    useRenderStore.setState({ rows: [running] });
    useSessionStore.setState({ selectedRenderId: 'run' });
    useEstimatesStore.setState({ estimates: { run: { seconds: 240, runningSince: Date.now() - 600_000 } } });
    useNoticesStore.setState({ notices: [] });
    client.render.cancel.mockRejectedValueOnce(new Error('unknown operation'));
    renderWithTheme(<RenderDetail />);
    expect(screen.getByRole('progressbar', { name: 'take · seed 7 progress' })).toBeInTheDocument();
    // Half done after ten minutes: about ten more, from its own progress
    // rather than the plan's four-minute estimate.
    expect(screen.getByText(/about (9|10) min left/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('the take could not be cancelled');
    });
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('copies the prompt without the asynchronous clipboard, as over plain http', async () => {
    const user = userEvent.setup();
    useNoticesStore.setState({ notices: [] });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
    const exec = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: exec });
    renderWithTheme(<RenderDetail />);
    await user.click(screen.getByRole('button', { name: /copy/i }));
    await waitFor(() => {
      expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('prompt copied');
    });
    expect(exec).toHaveBeenCalledWith('copy');
  });

  it('says when a take\'s clip was removed to make room, and what Keep does', () => {
    useRenderStore.setState({ pruned: new Set(['j']) });
    renderWithTheme(<RenderDetail />);
    expect(screen.getByText(/The clip of this take was removed to make room/)).toBeInTheDocument();
    expect(document.querySelector('video')).toBeNull();
    // Nothing that needs the clip is offered.
    expect(screen.queryByRole('link', { name: 'Download' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Follow this take' })).toBeNull();
    useRenderStore.setState({ pruned: new Set() });
  });

  it('explains Keep beside it', () => {
    useRenderStore.setState({ pruned: new Set() });
    renderWithTheme(<RenderDetail />);
    expect(screen.getByText(/Keep this take so its clip is never removed/)).toBeInTheDocument();
  });

  it('does not name today\'s default as the card of a take that recorded none', () => {
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'Lightricks/LTX-2.5-distilled-comfy-int8', engines: [{ model: 'Lightricks/LTX-2.5-distilled-comfy-int8', family: 'ltx-2.5', display_name: 'LTX-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }] } });
    // From before LTX arrived, so it ran on H3 whatever the default is now.
    useRenderStore.setState({ rows: [{ ...take, input: { prompt: 'a fox', seed: 7 } }] });
    const { unmount } = renderWithTheme(<RenderDetail />);
    expect(screen.getByText('fleet default')).toBeInTheDocument();
    expect(screen.getByText('the card was not recorded')).toBeInTheDocument();
    expect(screen.queryByText('LTX-2.5 · Distilled')).toBeNull();
    expect(screen.queryByText('WORKFLOW')).toBeNull();
    expect(screen.getByText('ADAPTER')).toBeInTheDocument();
    unmount();
    // From after, with nothing that tells the family: neither family's facts.
    useRenderStore.setState({ rows: [{ ...take, submitted_at: LTX_ARRIVED_AT + 60, input: { prompt: 'a fox', seed: 7 } }] });
    renderWithTheme(<RenderDetail />);
    expect(screen.queryByText('WORKFLOW')).toBeNull();
    expect(screen.queryByText('ADAPTER')).toBeNull();
    useReadinessStore.setState({ report: null });
  });

  it('names an LTX take\'s own card and workflow, not H3 settings', () => {
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'minimax/h3', engines: [{ model: 'Lightricks/LTX-2.5-distilled-comfy-int8', family: 'ltx-2.5', display_name: 'LTX-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }] } });
    useRenderStore.setState({ rows: [{ ...take, input: { prompt: 'a fox', seed: 7, model: 'Lightricks/LTX-2.5-distilled-comfy-int8', pipeline: 'retake', size: '512x512', editing: { operation: 'retake', start_seconds: 1, end_seconds: 2 } } }] });
    renderWithTheme(<RenderDetail />);
    expect(screen.getByText('LTX-2.5 · Distilled')).toBeInTheDocument();
    expect(screen.getAllByText('Retake a region').length).toBeGreaterThan(0);
    expect(screen.queryByText('ADAPTER')).toBeNull();
    useReadinessStore.setState({ report: null });
  });
});
