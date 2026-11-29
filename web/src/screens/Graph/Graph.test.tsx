import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../../api/instance';
import type { RenderPlan, StudioClient } from '../../api';
import { useAssetsStore, useComposerStore, useGraphStore, useHistoryStore, useNoticesStore, useReadinessStore, useRefinerStore, useRenderStore, useSessionStore } from '../../state';
import { renderWithTheme } from '../../test/render';
import { timing } from '../../graph';
import { theme } from '../../theme/theme';
import { Graph } from './Graph';

describe('Graph', () => {
  const client = {
    plan: vi.fn(),
    render: { start: vi.fn() },
    media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/s/t/media/assets/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/s/t/media/renders/${path.split('/').pop() ?? ''}`) },
  };
  beforeEach(() => {
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], viewport: { x: 0, y: 0, zoom: 1 } });
    useComposerStore.getState().reset();
    useComposerStore.getState().setPrompt('A red fox trots across a snowy meadow at dawn.');
    useComposerStore.getState().addReference({ role: 'first_frame', sha256: 'a'.repeat(64), label: 'keyframe_dawn.png', kind: 'image' });
    useRefinerStore.getState().dismiss();
    useRenderStore.setState({ rows: [] });
    useSessionStore.setState({ view: 'graph' });
    useReadinessStore.setState({
      report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', default_host: 'kite6', video_models: ['minimax/h3-int8', 'minimax/h3-bf16'], clip_seconds: [4, 15], lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }] },
    });
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('draws the shot as a chain and opens the model picker', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Graph />);
    expect(screen.getByRole('region', { name: 'Graph' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'SOURCES' })).toHaveTextContent('keyframe_dawn.png');
    expect(screen.getByRole('group', { name: 'INTENT' })).toHaveTextContent('10 words · plain intent');
    expect(screen.getByRole('group', { name: 'MODEL' })).toHaveTextContent('resident · kite6');
    expect(screen.getByRole('group', { name: 'OUTPUT' })).toHaveTextContent('awaiting render');
    await user.click(screen.getByRole('button', { name: /MiniMax H3/ }));
    expect(screen.getByText('MiniMax H3 int8')).toBeInTheDocument();
    expect(screen.getByText('resident on kite6')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Render' })).toBeDisabled();
  });

  it('selects a running node without losing its running state', async () => {
    const user = userEvent.setup();
    useRefinerStore.setState({ operationId: 'r', status: { operation_id: 'r', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' } });
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Select GUIDE · REFINE' }));
    const guide = screen.getByRole('group', { name: 'GUIDE · REFINE' });
    expect(guide).toHaveAttribute('data-state', 'running');
    expect(guide).toHaveAttribute('data-selected', 'true');
    expect(screen.getByRole('button', { name: 'Select GUIDE · REFINE' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the guide running and the latest take in the output, and follows the rewrite from the guide', async () => {
    const user = userEvent.setup();
    useRefinerStore.setState({ operationId: 'r', status: { operation_id: 'r', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' } });
    useRenderStore.setState({ rows: [{ operation_id: 'take', state: 'succeeded', submission: 'accepted', submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', input: { prompt: 'x' }, result: { job_id: 'j', video_path: 'renders/take.mp4', thumbnail_path: 'renders/take.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46 } }] });
    useSessionStore.setState({ draftTakes: useRenderStore.getState().rows.map((row) => row.operation_id) });
    renderWithTheme(<Graph />);
    expect(screen.getByRole('group', { name: 'GUIDE · REFINE' })).toHaveAttribute('data-state', 'running');
    expect(screen.getByText('guide running')).toBeInTheDocument();
    const output = screen.getByRole('group', { name: 'OUTPUT' });
    expect(output.querySelector('[style*="media/renders/take.jpg"]')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open take' }));
    expect(useSessionStore.getState()).toMatchObject({ selectedRenderId: 'take', returnView: 'graph' });
    // The rewrite is followed where it runs, never by leaving the graph.
    await user.click(screen.getByRole('button', { name: 'follow the rewrite' }));
    expect(screen.getByRole('dialog', { name: 'Edit REFINE' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /open in compose/ })).toBeNull();
  });

  it('applies the picked model to the shot and keeps a graph launch on the graph', async () => {
    const user = userEvent.setup();
    client.plan.mockImplementation((input: { model?: string | null }) =>
      Promise.resolve({ plan_digest: 'p'.repeat(64), model: input.model ?? 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 'fl2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6' }),
    );
    client.render.start.mockImplementation((input: unknown, id: string) => Promise.resolve({ operation_id: id, state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input }));
    // Only a placed model can be picked; here both are resident.
    useReadinessStore.setState({
      report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', default_host: 'kite6', video_models: ['minimax/h3-int8', 'minimax/h3-bf16'], clip_seconds: [4, 15], lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8', 'minimax/h3-bf16'] }] },
    });
    renderWithTheme(<Graph />);
    // The advertised shortcut opens the picker from wherever focus is, and focus lands in it.
    await user.keyboard('{Meta>}k{/Meta}');
    expect(screen.getByRole('dialog', { name: 'Choose model' })).toHaveFocus();
    // Escape closes it, and Control opens it as Command does.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Choose model' })).toBeNull();
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.getByRole('dialog', { name: 'Choose model' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /bf16/ }));
    expect(screen.queryByRole('dialog', { name: 'Choose model' })).toBeNull();
    expect(useComposerStore.getState().model).toBe('minimax/h3-bf16');
    expect(screen.getByRole('group', { name: 'MODEL' })).toHaveTextContent('MiniMax H3 bf16');
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Render' })).toBeEnabled();
    });
    expect(client.plan).toHaveBeenCalledWith(expect.objectContaining({ model: 'minimax/h3-bf16' }));
    // The advertised shortcut launches from anywhere on the graph, with Control too.
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => {
      expect(client.render.start).toHaveBeenCalledTimes(1);
    });
    expect(useSessionStore.getState().view).toBe('graph');
    // The default is left to the child, so the request carries no model.
    await user.click(screen.getByRole('button', { name: /MiniMax H3/ }));
    await user.click(screen.getByRole('button', { name: /int8/ }));
    expect(useComposerStore.getState().model).toBeNull();
  });

  it('shows the take in flight in the output rather than an older success', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({
      rows: [
        { operation_id: 'now', state: 'running', submission: 'accepted', submitted_at: 3, updated_at: 4, stale: false, input_digest: 'd', progress: 0.4, stage: 'sampling', input: { prompt: 'y' } },
        { operation_id: 'take', state: 'succeeded', submission: 'accepted', submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', input: { prompt: 'x' }, result: { job_id: 'j', video_path: 'renders/take.mp4', thumbnail_path: 'renders/take.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46 } },
      ],
    });
    useSessionStore.setState({ draftTakes: useRenderStore.getState().rows.map((row) => row.operation_id) });
    renderWithTheme(<Graph />);
    const output = screen.getByRole('group', { name: 'OUTPUT' });
    expect(output).toHaveTextContent('rendering · 40%');
    expect(output).toHaveTextContent('sampling');
    expect(output.querySelector('[style*="media/renders/take.jpg"]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open take' }));
    expect(useSessionStore.getState().selectedRenderId).toBe('now');
  });

  it('keeps a plan refusal in the graph bar until the next edit', async () => {
    const user = userEvent.setup();
    client.plan.mockRejectedValueOnce(new Error('no MiniMax H3 card is placed'));
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no MiniMax H3 card is placed');
    // The refusal stays where the shot is written, not in a passing notice.
    expect(useNoticesStore.getState().notices.map((notice) => notice.title)).not.toContain('no MiniMax H3 card is placed');
    act(() => { useComposerStore.getState().setPrompt('A red fox, edited.'); });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a failed newest take in the output rather than the older success', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({
      rows: [
        { operation_id: 'bad', state: 'failed', submission: 'accepted', submitted_at: 3, updated_at: 4, stale: false, input_digest: 'd', error: 'the host ran out of memory', input: { prompt: 'y' } },
        { operation_id: 'take', state: 'succeeded', submission: 'accepted', submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', input: { prompt: 'x' }, result: { job_id: 'j', video_path: 'renders/take.mp4', thumbnail_path: 'renders/take.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46 } },
      ],
    });
    useSessionStore.setState({ draftTakes: useRenderStore.getState().rows.map((row) => row.operation_id) });
    renderWithTheme(<Graph />);
    const output = screen.getByRole('group', { name: 'OUTPUT' });
    expect(output).toHaveTextContent('failed · open for the reason');
    expect(output).toHaveTextContent('the host ran out of memory');
    expect(output.querySelector('[style*="media/renders/take.jpg"]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open take' }));
    expect(useSessionStore.getState().selectedRenderId).toBe('bad');
  });

  it('shows a queued take as queued, not rendering', () => {
    useRenderStore.setState({
      rows: [{ operation_id: 'later', state: 'queued', submission: 'accepted', submitted_at: 3, updated_at: 3, stale: false, input_digest: 'd', input: { prompt: 'y' } }],
    });
    useSessionStore.setState({ draftTakes: useRenderStore.getState().rows.map((row) => row.operation_id) });
    renderWithTheme(<Graph />);
    const output = screen.getByRole('group', { name: 'OUTPUT' });
    expect(output).toHaveTextContent('queued');
    expect(output).not.toHaveTextContent('rendering');
    expect(output).toHaveAttribute('data-state', 'default');
  });

  it('shows the take rendering ahead of the ones queued behind it', () => {
    useRenderStore.setState({
      rows: [
        { operation_id: 'q2', state: 'queued', submission: 'accepted', submitted_at: 5, updated_at: 5, stale: false, input_digest: 'd', input: { prompt: 'y', batch: 'b' } },
        { operation_id: 'r1', state: 'running', submission: 'accepted', submitted_at: 4, updated_at: 6, stale: false, input_digest: 'd', progress: 0.7, stage: 'decoding', input: { prompt: 'y', batch: 'b' } },
      ],
    });
    useSessionStore.setState({ draftTakes: useRenderStore.getState().rows.map((row) => row.operation_id) });
    renderWithTheme(<Graph />);
    const output = screen.getByRole('group', { name: 'OUTPUT' });
    expect(output).toHaveTextContent('rendering · 70%');
    expect(output).toHaveTextContent('decoding');
  });

  it('shows a refinement that failed with its reason', () => {
    useRefinerStore.setState({ operationId: 'r', status: { operation_id: 'r', state: 'failed', submission: 'accepted', submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', error: 'the guide model is not placed' } });
    renderWithTheme(<Graph />);
    const guide = screen.getByRole('group', { name: 'GUIDE · REFINE' });
    expect(guide).toHaveAttribute('data-state', 'error');
    expect(guide).toHaveTextContent('failed · the guide model is not placed');
  });
});

describe('Graph arrangement', () => {
  beforeEach(() => {
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], viewport: { x: 0, y: 0, zoom: 1 } });
    useComposerStore.getState().reset();
    useComposerStore.getState().setPrompt('A red fox.');
    useRefinerStore.getState().dismiss();
    useRenderStore.setState({ rows: [] });
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', default_host: 'kite6', video_models: ['minimax/h3-int8'], lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }] } });
    setClient({ media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`) } } as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('draws the nodes where tidy puts them and the wires between their ports', () => {
    renderWithTheme(<Graph />);
    expect(useGraphStore.getState().counts).toEqual({ nodes: 5, wires: 4 });
    expect(screen.getByTestId('node-model')).toHaveStyle({ left: '700px', top: '120px' });
    expect(screen.getByTestId('node-output')).toHaveStyle({ left: '1060px', top: '130px' });
    expect(screen.getByTestId('wire-sources-model')).toHaveAttribute('d', 'M300 150 C 500 150, 500 190, 700 190');
  });

  it('moves a node where the operator drags it, the wire follows, and tidy puts it back', () => {
    renderWithTheme(<Graph />);
    const handle = screen.getByTestId('node-model').querySelector('[data-handle="move"]');
    if (handle === null) {
      throw new Error('no handle');
    }
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 800, clientY: 200 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 840, clientY: 260 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 840, clientY: 260 });
    expect(useGraphStore.getState().positions.model).toEqual({ x: 737, y: 176 });
    expect(screen.getByTestId('node-model')).toHaveStyle({ left: '737px', top: '176px' });
    expect(screen.getByTestId('wire-sources-model')).toHaveAttribute('d', 'M300 150 C 518.5 150, 518.5 246, 737 246');
    fireEvent.click(screen.getByRole('button', { name: 'tidy' }));
    expect(useGraphStore.getState().positions).toEqual({});
    expect(screen.getByTestId('node-model')).toHaveStyle({ left: '700px', top: '120px' });
  });

  it('fits the shot into the frame, resets the zoom, and a click on empty canvas clears the selection', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'fit' }));
    const fitted = useGraphStore.getState().viewport;
    // The five-node shot spans 1320 by 520 canvas pixels; the frame under
    // the test runner measures as the design's 1280 by 686 artboard.
    expect(fitted.zoom).toBeCloseTo((1280 - 40) / 1320, 3);
    expect(fitted).toMatchObject({ x: 20, y: 85 });
    expect(screen.getByTestId('graph-layer')).toHaveStyle({ transform: `translate(20px, 85px) scale(${String(fitted.zoom)})` });
    expect(screen.getByRole('button', { name: 'Reset zoom' })).toHaveTextContent('94%');
    await user.click(screen.getByRole('button', { name: 'Reset zoom' }));
    expect(useGraphStore.getState().viewport).toEqual({ x: 0, y: 0, zoom: 1 });
    await user.click(screen.getByRole('button', { name: 'Select MODEL' }));
    expect(useGraphStore.getState().selected).toBe('model');
    fireEvent.click(screen.getByRole('region', { name: 'Graph' }));
    expect(useGraphStore.getState().selected).toBeNull();
  });

  it('selects a node on its header, clears with Escape, and folds on a double-click', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Select MODEL' }));
    expect(useGraphStore.getState().selected).toBe('model');
    expect(screen.getByTestId('node-model')).toHaveAttribute('data-state', 'selected');
    await user.keyboard('{Escape}');
    expect(useGraphStore.getState().selected).toBeNull();
    const header = screen.getByTestId('node-sources').firstElementChild;
    if (header === null) {
      throw new Error('no header');
    }
    fireEvent.doubleClick(header);
    expect(useGraphStore.getState().collapsed).toEqual(['sources']);
    // A folded model node keeps the model's name in its header.
    await user.click(screen.getByRole('button', { name: 'Fold MODEL' }));
    expect(screen.getByRole('group', { name: 'MODEL · MiniMax H3' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unfold MODEL · MiniMax H3' }));
    expect(screen.getByRole('group', { name: 'MODEL' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Sources')).toBeNull();
    // A folded node keeps its ports, level with its header, and its wire follows.
    expect(screen.getByRole('button', { name: 'Sources out' })).toBeInTheDocument();
    expect(screen.getByTestId('wire-sources-model')).toHaveAttribute('d', 'M300 110 C 500 110, 500 190, 700 190');
    // The intent's header only selects, so the double-click that folds it
    // never leaves the graph; its text is what opens the writing surface.
    await user.dblClick(screen.getByRole('button', { name: 'Select INTENT' }));
    expect(useSessionStore.getState().view).toBe('graph');
    expect(useGraphStore.getState().collapsed).toContain('intent');
    // The keyboard reaches the same fold through the header's control.
    const unfold = screen.getByRole('button', { name: 'Unfold INTENT' });
    expect(unfold).toHaveAttribute('aria-expanded', 'false');
    unfold.focus();
    await user.keyboard('{Enter}');
    expect(useGraphStore.getState().collapsed).not.toContain('intent');
    expect(screen.getByRole('button', { name: 'Fold INTENT' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'No take yet' })).toBeDisabled();
  });
});

describe('Graph editing', () => {
  const plan = (over: Partial<RenderPlan>): RenderPlan => ({ plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: 'turbo4', seed: 7, audio: true, render_host: 'kite6', estimated_seconds: 272, ...over });
  const client = { plan: vi.fn(), media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`) } };
  beforeEach(() => {
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], viewport: { x: 0, y: 0, zoom: 1 } });
    useComposerStore.getState().reset();
    useComposerStore.getState().setPrompt('A red fox.');
    useComposerStore.getState().addReference({ role: 'first_frame', sha256: 'a'.repeat(64), label: 'dawn.png', kind: 'image' });
    useRefinerStore.getState().dismiss();
    useRenderStore.setState({ rows: [] });
    useAssetsStore.setState({ assets: [{ sha256: 'b'.repeat(64), kind: 'image', size_bytes: 1, media_type: 'image/png', label: 'dusk.png', added_at: 1, width: 1344, height: 768 }], count: 1, truncated: false, uploading: 0, error: null });
    useReadinessStore.setState({
      report: {
        ready: true,
        api_reachable: true,
        default_model: 'minimax/h3-int8',
        default_host: 'kite6',
        video_models: ['minimax/h3-int8'],
        clip_seconds: [4, 15],
        lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }],
        qualities: [
          { model: 'minimax/h3-int8', name: 'draft', title: 'Draft', note: '', steps: 4, adapter: 'turbo4', estimated_seconds: 272 },
          { model: 'minimax/h3-int8', name: 'best', title: 'Best', note: '', steps: 20, adapter: null, estimated_seconds: 785 },
        ],
      },
    });
    client.plan.mockReset();
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
    timing.replanMs = 600;
    timing.rippleMs = 1600;
  });

  it('ends the ripple when the plan is cleared before it fades', async () => {
    timing.replanMs = 30;
    timing.rippleMs = 60000;
    const user = userEvent.setup();
    client.plan.mockImplementation((input: { steps?: number }) =>
      Promise.resolve(plan({ plan_digest: `steps-${String(input.steps ?? 4)}`.padEnd(64, 'x'), steps: input.steps ?? 4, adapter: input.steps === 20 ? null : 'turbo4', estimated_seconds: input.steps === 20 ? 785 : 272 })),
    );
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit MODE' }));
    await user.click(screen.getByRole('radio', { name: 'frames' }));
    await waitFor(() => {
      expect(client.plan).toHaveBeenCalledTimes(1);
    });
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Edit STEPS' }));
    await user.click(screen.getByRole('radio', { name: 'Best' }));
    const model = screen.getByTestId('node-model');
    await waitFor(() => {
      expect(model).toHaveTextContent('~5 min → ~13 min');
    });
    // Emptying the prompt clears the plan and no replacement comes; the
    // ripple would otherwise stay amber until the next plan.
    act(() => {
      useComposerStore.getState().setPrompt('');
    });
    expect(model).not.toHaveTextContent('→ ~13 min');
    expect(screen.getByRole('button', { name: 'Edit STEPS' })).not.toHaveStyle({ color: theme.color.foxlight });
    // The same plan landing again, digest and all, does not revive the ripple.
    const again = useComposerStore.getState();
    act(() => {
      useComposerStore.setState({ plan: plan({ plan_digest: 'steps-20'.padEnd(64, 'x'), steps: 20, adapter: null, estimated_seconds: 785 }), revision: again.revision });
    });
    expect(model).toHaveTextContent('~13 min');
    expect(model).not.toHaveTextContent('→ ~13 min');
  });

  it('edits the mode and the quality on the model node, and plans again after a pause', async () => {
    timing.replanMs = 30;
    timing.rippleMs = 200;
    const user = userEvent.setup();
    client.plan.mockImplementation((input: { mode?: string; steps?: number }) =>
      Promise.resolve(plan({ plan_digest: `${input.mode ?? 'auto'}-${String(input.steps ?? 4)}`.padEnd(64, 'x'), mode: input.mode === 'fl2va' ? 'fl2va' : 't2va', steps: input.steps ?? 4, adapter: input.steps === 20 ? null : 'turbo4', estimated_seconds: input.steps === 20 ? 785 : 272 })),
    );
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit MODE' }));
    await user.click(screen.getByRole('radio', { name: 'frames' }));
    expect(useComposerStore.getState().mode).toBe('fl2va');
    await waitFor(() => {
      expect(client.plan).toHaveBeenCalledTimes(1);
    });
    expect(client.plan.mock.calls[0]?.[0]).toMatchObject({ mode: 'fl2va' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    // The quality control sets the adapter and the steps as one; the plan
    // that follows moves the estimate, and the model node says so for a moment.
    await user.click(screen.getByRole('button', { name: 'Edit STEPS' }));
    await user.click(screen.getByRole('radio', { name: 'Best' }));
    expect(useComposerStore.getState()).toMatchObject({ steps: 20, lora: null });
    const model = screen.getByTestId('node-model');
    // The ripple is brief, so both of its signs are read in one look.
    await waitFor(() => {
      expect(model).toHaveTextContent('~5 min → ~13 min');
      expect(screen.getByRole('button', { name: 'Edit STEPS' })).toHaveStyle({ color: theme.color.foxlight });
    });
    await waitFor(() => {
      expect(model).not.toHaveTextContent('~5 min →');
    });
    expect(model).toHaveTextContent('~13 min');
  });

  it('adds and removes references on the sources node', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: '+ reference' }));
    expect(screen.getByRole('dialog', { name: 'Edit REFERENCE' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'end frame' }));
    await user.click(screen.getByRole('button', { name: 'dusk.png' }));
    expect(useComposerStore.getState().references.map((reference) => [reference.role, reference.label])).toEqual([
      ['first_frame', 'dawn.png'],
      ['last_frame', 'dusk.png'],
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Remove dawn.png' }));
    expect(useComposerStore.getState().references.map((reference) => reference.label)).toEqual(['dusk.png']);
    expect(screen.getByRole('group', { name: 'SOURCES' })).toHaveTextContent('1');
  });

  it('offers an LTX shot only its own roles on the sources node, and takes sound as source audio', async () => {
    const user = userEvent.setup();
    const sound = { sha256: 'c'.repeat(64), kind: 'audio' as const, size_bytes: 1, media_type: 'audio/wav', label: 'voice.wav', added_at: 1 };
    useAssetsStore.setState({ assets: [...useAssetsStore.getState().assets, sound], count: 2 });
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'ltx', video_models: ['ltx'], lanes: [], engines: [{ model: 'ltx', family: 'ltx-2.5', default_steps: 8, default_seconds: 5, fps: 24, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, audio_conditioning: true, pipelines: ['distilled_two_stage'] }] } });
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: '+ reference' }));
    const roles = within(screen.getByRole('group', { name: 'Role' }));
    expect(roles.queryByRole('radio', { name: 'reference' })).toBeNull();
    expect(roles.queryByRole('radio', { name: 'follow' })).toBeNull();
    await user.click(roles.getByRole('radio', { name: 'source audio' }));
    await user.click(screen.getByRole('button', { name: 'voice.wav' }));
    expect(useComposerStore.getState().workflow.audio_conditioning).toEqual({ start_seconds: 0 });
  });

  it('edits the prompt in place', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit prompt' }));
    const box = screen.getByRole('textbox', { name: 'Prompt' });
    await user.type(box, ' Low sun.');
    expect(useComposerStore.getState().prompt).toBe('A red fox. Low sun.');
    expect(screen.getByRole('group', { name: 'INTENT' })).toHaveTextContent('A red fox. Low sun.');
  });
});

describe('Graph re-planning guards', () => {
  const client = { plan: vi.fn(), media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`) } };
  beforeEach(() => {
    timing.replanMs = 20;
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], viewport: { x: 0, y: 0, zoom: 1 } });
    useComposerStore.getState().reset();
    useComposerStore.getState().setPrompt('A red fox.');
    useRefinerStore.getState().dismiss();
    useRenderStore.setState({ rows: [] });
    useNoticesStore.setState({ notices: [] });
    useReadinessStore.setState({
      report: {
        ready: true,
        api_reachable: true,
        default_model: 'minimax/h3-int8',
        default_host: 'kite6',
        video_models: ['minimax/h3-int8', 'minimax/h3-bf16'],
        lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8', 'minimax/h3-bf16'] }],
        qualities: [
          { model: 'minimax/h3-int8', name: 'draft', title: 'Draft', note: '', steps: 4, adapter: 'turbo4', estimated_seconds: 272 },
          { model: 'minimax/h3-bf16', name: 'best', title: 'Best bf16', note: '', steps: 20, adapter: null, estimated_seconds: 900 },
        ],
      },
    });
    client.plan.mockReset();
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
    timing.replanMs = 600;
  });

  it('plans a refused revision once, not every pause', async () => {
    const user = userEvent.setup();
    client.plan.mockRejectedValue(new Error('frames mode needs a first frame'));
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit MODE' }));
    await user.click(screen.getByRole('radio', { name: 'frames' }));
    await waitFor(() => {
      expect(client.plan).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(client.plan).toHaveBeenCalledTimes(1);
    // The next edit plans again.
    await user.click(screen.getByRole('radio', { name: 'text' }));
    await waitFor(() => {
      expect(client.plan).toHaveBeenCalledTimes(2);
    });
  });

  it('counts a plan pressed before the pause as the attempt for that revision', async () => {
    // A long pause, so the press lands first however loaded the runner is.
    timing.replanMs = 1500;
    const user = userEvent.setup();
    client.plan.mockRejectedValue(new Error('frames mode needs a first frame'));
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit MODE' }));
    await user.click(screen.getByRole('radio', { name: 'frames' }));
    await user.keyboard('{Escape}');
    // Plan pressed at once, before the pause would have asked.
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    await waitFor(() => {
      expect(client.plan).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 1800));
    expect(client.plan).toHaveBeenCalledTimes(1);
  });

  it('plans a revision edited while a slow review was running', async () => {
    timing.replanMs = 30;
    const user = userEvent.setup();
    let release: (() => void) | undefined;
    client.plan.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          release = () => {
            reject(new Error('frames mode needs a first frame'));
          };
        }),
    );
    const resolved: RenderPlan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: 'turbo4', seed: 7, audio: true, render_host: 'kite6', estimated_seconds: 272 };
    client.plan.mockResolvedValue(resolved);
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit MODE' }));
    await user.click(screen.getByRole('radio', { name: 'frames' }));
    await waitFor(() => {
      expect(client.plan).toHaveBeenCalledTimes(1);
    });
    // Edited under the slow review: a newer revision the review does not cover.
    await user.click(screen.getByRole('radio', { name: 'text' }));
    release?.();
    await waitFor(() => {
      expect(client.plan).toHaveBeenCalledTimes(2);
    });
    expect(client.plan.mock.calls[1]?.[0]).toMatchObject({ mode: 't2va' });
  });

  it('offers the quality settings of the model the shot pinned, before any plan', async () => {
    const user = userEvent.setup();
    useComposerStore.getState().setModel('minimax/h3-bf16');
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit STEPS' }));
    expect(screen.getByRole('radio', { name: 'Best bf16' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Draft' })).toBeNull();
  });
});

describe('Graph history and the diff line', () => {
  beforeEach(() => {
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], viewport: { x: 0, y: 0, zoom: 1 } });
    useComposerStore.getState().reset();
    useHistoryStore.getState().clear();
    useComposerStore.getState().setPrompt('A red fox.');
    useRefinerStore.getState().dismiss();
    useRenderStore.setState({ rows: [] });
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', default_host: 'kite6', video_models: ['minimax/h3-int8'], lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }] } });
    setClient({ plan: vi.fn(), media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`) } } as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('steps an edit back with Command Z and forward with Command Shift Z, and from the tool strip', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit MODE' }));
    await user.click(screen.getByRole('radio', { name: 'frames' }));
    expect(useComposerStore.getState().mode).toBe('fl2va');
    // The radio still has the focus; it has no undo of its own, so the
    // shortcut reaches the shot's history from there.
    expect(screen.getByRole('radio', { name: 'frames' })).toHaveFocus();
    await user.keyboard('{Meta>}z{/Meta}');
    expect(useComposerStore.getState().mode).toBe('auto');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'redo' })).toBeEnabled();
    await user.keyboard('{Meta>}{Shift>}z{/Shift}{/Meta}');
    expect(useComposerStore.getState().mode).toBe('fl2va');
    await user.click(screen.getByRole('button', { name: 'undo' }));
    expect(useComposerStore.getState().mode).toBe('auto');
    // Typing in the prompt editor keeps the field's own undo.
    await user.click(screen.getByRole('button', { name: 'Edit prompt' }));
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), ' Low sun.');
    await user.keyboard('{Meta>}z{/Meta}');
    // The document did not step back: the typed text is still there (the
    // field's own undo is the browser's, which the test runner lacks).
    expect(useComposerStore.getState().prompt).toContain('A red fox. Low sun.');
  });

  it('shows only the takes this draft launched, and compares with the newest of them', () => {
    // A take from another shot in the history belongs to that shot, not this graph.
    useRenderStore.setState({ rows: [{ operation_id: 'other', state: 'succeeded', submission: 'accepted', submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', input: { prompt: 'A grey wolf.', mode: 'fl2va', seconds: 8 }, result: { job_id: 'j', video_path: 'renders/other.mp4', thumbnail_path: 'renders/other.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46 } }] });
    useSessionStore.setState({ draftTakes: [] });
    renderWithTheme(<Graph />);
    expect(screen.getByRole('group', { name: 'OUTPUT' }).querySelector('[style*="media/renders/other.jpg"]')).toBeNull();
    expect(screen.queryByLabelText('Changes since the last take')).toBeNull();
  });

  it('says what moved since the last take under the prompt', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({
      rows: [{ operation_id: 'take', state: 'succeeded', submission: 'accepted', submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', input: { prompt: 'A red fox.', mode: 'fl2va', seconds: 4, audio: true, references: [] } }],
    });
    useSessionStore.setState({ draftTakes: useRenderStore.getState().rows.map((row) => row.operation_id) });
    renderWithTheme(<Graph />);
    expect(screen.getByLabelText('Changes since the last take')).toHaveTextContent('mode fl2va → auto');
    expect(screen.getByLabelText('Changes since the last take')).toHaveTextContent('length 4 → default');
    await user.click(screen.getByRole('button', { name: 'Edit MODE' }));
    await user.click(screen.getByRole('radio', { name: 'frames' }));
    await user.click(screen.getByRole('button', { name: 'Edit LENGTH' }));
    expect(screen.getByLabelText('Changes since the last take')).not.toHaveTextContent('mode');
  });
});

describe('Graph chain and branches', () => {
  const plan: RenderPlan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 'fl2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: 'turbo4', seed: 7, audio: true, render_host: 'kite6', estimated_seconds: 272 };
  beforeEach(() => {
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], expanded: [], viewport: { x: 0, y: 0, zoom: 1 } });
    useComposerStore.getState().reset();
    useComposerStore.getState().setPrompt('A red fox.');
    useComposerStore.setState({ plan });
    useRefinerStore.getState().dismiss();
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', default_host: 'kite6', video_models: ['minimax/h3-int8'], lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }] } });
    setClient({ plan: vi.fn(), media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`) } } as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('unfolds the engine chain on the model node and remembers it', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({ rows: [] });
    renderWithTheme(<Graph />);
    expect(screen.queryByLabelText('Engine chain')).toBeNull();
    const unfold = screen.getByRole('button', { name: 'engine chain' });
    expect(unfold).toHaveAttribute('aria-expanded', 'false');
    await user.click(unfold);
    const chain = screen.getByLabelText('Engine chain');
    expect(chain).toHaveTextContent('res_multistep · simple · 4 steps · seed 7');
    expect(chain).toHaveTextContent('turbo4 · strength card');
    expect(useGraphStore.getState().expanded).toEqual(['model']);
  });

  it('hangs a sweep off the output as take branches that open their takes', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({
      rows: [
        { operation_id: 'b', state: 'running', submission: 'accepted', submitted_at: 3, updated_at: 4, stale: false, input_digest: 'd', progress: 0.5, input: { prompt: 'x', batch: 's', seed: 8 } },
        { operation_id: 'a', state: 'succeeded', submission: 'accepted', submitted_at: 3, updated_at: 4, stale: false, input_digest: 'd', input: { prompt: 'x', batch: 's', seed: 7 }, result: { job_id: 'j', video_path: 'renders/a.mp4', thumbnail_path: 'renders/a.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46 } },
      ],
    });
    useSessionStore.setState({ draftTakes: useRenderStore.getState().rows.map((row) => row.operation_id) });
    renderWithTheme(<Graph />);
    expect(screen.getByRole('group', { name: 'TAKE · 01' })).toHaveTextContent('seed 7 · succeeded');
    expect(screen.getByRole('group', { name: 'TAKE · 02' })).toHaveAttribute('data-state', 'running');
    expect(screen.getByTestId('node-take-a')).toHaveStyle({ left: '1300px', top: '90px' });
    expect(screen.getByTestId('wire-output-take-b')).toHaveAttribute('data-state', 'default');
    expect(screen.getByTestId('wire-output-take-a')).toHaveAttribute('data-state', 'active');
    await user.click(screen.getByRole('button', { name: 'Open take 1' }));
    expect(useSessionStore.getState().selectedRenderId).toBe('a');
  });
});

describe('Graph stands on its own', () => {
  const client = {
    plan: vi.fn(),
    render: { start: vi.fn(), cancel: vi.fn() },
    media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/s/t/media/assets/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/s/t/media/renders/${path.split('/').pop() ?? ''}`) },
  };
  beforeEach(() => {
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], viewport: { x: 0, y: 0, zoom: 1 } });
    useComposerStore.getState().reset();
    useRefinerStore.getState().dismiss();
    useRenderStore.setState({ rows: [] });
    useSessionStore.setState({ view: 'graph', workspace: 'graph', returnView: 'graph' });
    useReadinessStore.setState({
      report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', default_host: 'kite6', video_models: ['minimax/h3-int8'], clip_seconds: [4, 15], lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }] },
    });
    client.render.cancel.mockReset();
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('starts an empty shot from the prompt editor, with the same starts as the welcome', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit prompt' }));
    const starts = screen.getByRole('group', { name: 'Starts' });
    await user.click(within(starts).getByRole('button', { name: /Rain on a harbour at night/ }));
    expect(useComposerStore.getState().prompt).toBe('Rain on a harbour at night');
    // Once there is a prompt the starts step aside.
    expect(screen.queryByRole('group', { name: 'Starts' })).toBeNull();
  });

  it('refines from the guide and from the bar, and waits for a prompt to refine', async () => {
    const user = userEvent.setup();
    const start = vi.fn(() => Promise.resolve());
    useRefinerStore.setState({ start });
    renderWithTheme(<Graph />);
    expect(screen.getByRole('button', { name: 'refine with the guide' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Refine' })).toBeDisabled();
    act(() => {
      useComposerStore.getState().setPrompt('A heron lifts off a misty pond.');
    });
    await user.click(screen.getByRole('button', { name: 'refine with the guide' }));
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'A heron lifts off a misty pond.' }));
  });

  it('closes the review when the operator keeps their prompt, and starts each rewrite undecided', async () => {
    const user = userEvent.setup();
    const done = (id: string) => ({ operation_id: id, state: 'succeeded' as const, submission: 'accepted' as const, submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd' });
    act(() => {
      useComposerStore.getState().setPrompt('scene: a fox\nmotion: still');
      useRefinerStore.setState({ operationId: 'r1', status: done('r1'), refined: 'scene: a red fox\nmotion: a slow push-in', mine: 'scene: a fox\nmotion: still' });
    });
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'review the rewrite' }));
    const editor = screen.getByRole('dialog', { name: 'Edit REFINE' });
    await user.click(within(editor).getAllByRole('button', { name: 'Accept' })[0] as HTMLElement);
    expect(editor).toHaveTextContent('✓ accepted');
    // A decision belongs to the rewrite it was made on.
    act(() => {
      useRefinerStore.setState({ operationId: 'r2', status: done('r2'), refined: 'scene: a red fox\nmotion: a slow push-in', mine: 'scene: a fox\nmotion: still' });
    });
    expect(screen.getByRole('dialog', { name: 'Edit REFINE' })).not.toHaveTextContent('✓ accepted');
    // The review's own Keep mine follows the per-section ones.
    const keeps = within(screen.getByRole('dialog', { name: 'Edit REFINE' })).getAllByRole('button', { name: 'Keep mine' });
    await user.click(keeps[keeps.length - 1] as HTMLElement);
    expect(screen.queryByRole('dialog', { name: 'Edit REFINE' })).toBeNull();
    expect(useRefinerStore.getState().operationId).toBeNull();
    expect(useComposerStore.getState().prompt).toBe('scene: a fox\nmotion: still');
  });

  it('cancels a take in flight from its node', async () => {
    const user = userEvent.setup();
    client.render.cancel.mockResolvedValue({ operation_id: 'now', state: 'cancelled', submission: 'accepted', submitted_at: 3, updated_at: 5, stale: false, input_digest: 'd' });
    useRenderStore.setState({
      rows: [{ operation_id: 'now', state: 'running', submission: 'accepted', submitted_at: 3, updated_at: 4, stale: false, input_digest: 'd', progress: 0.4, input: { prompt: 'y' } }],
    });
    useSessionStore.setState({ draftTakes: useRenderStore.getState().rows.map((row) => row.operation_id) });
    renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Cancel the take' }));
    expect(client.render.cancel).toHaveBeenCalledWith('now');
  });

  it('says on the model node what the plan says about the shot', () => {
    act(() => {
      useComposerStore.getState().setPrompt('A fox.');
      useComposerStore.setState({
        plan: { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6', warnings: ['canvas fitted to the card\'s pixel budget'], license_notice: 'Open-weight use is territorially scoped.' },
      });
    });
    renderWithTheme(<Graph />);
    const notes = screen.getByRole('list', { name: 'Plan notes' });
    expect(notes).toHaveTextContent("canvas fitted to the card's pixel budget");
    expect(notes).toHaveTextContent('Open-weight use is territorially scoped.');
  });

  it('counts its nodes and wires in the legend', () => {
    renderWithTheme(<Graph />);
    expect(screen.getByRole('region', { name: 'Graph' })).toHaveTextContent(/\d+ nodes · \d+ wires/);
  });
});
