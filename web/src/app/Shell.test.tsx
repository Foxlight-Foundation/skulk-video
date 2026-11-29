import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getClient, setClient } from '../api/instance';
import type { StudioClient } from '../api';
import { LTX_ARRIVED_AT, useComposerStore, useNoticesStore, useReadinessStore, useRenderStore, useSessionStore } from '../state';
import { renderWithTheme } from '../test/render';
import { Shell } from './Shell';

const empty = { operations: [], next_offset: null, active: 0, outstanding: 0 };

describe('Shell', () => {
  beforeEach(() => {
    // These cases are the simple form's; the graph's own cases set the graph.
    useSessionStore.setState({ view: 'compose', workspace: 'compose', returnView: 'compose', selectedRenderId: null, freshRenderId: null });
    useComposerStore.getState().reset();
    useReadinessStore.setState({ report: null, unreachable: false, checking: false, checkedAt: null });
    useRenderStore.setState({ rows: [], listedAt: null, polling: false });
    setClient({
      readiness: vi.fn().mockResolvedValue({
        ready: true,
        api_reachable: true,
        default_model: 'minimax/h3-int8',
        lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }],
      }),
      assets: { list: vi.fn().mockResolvedValue({ count: 0, assets: [] }) },
      render: { list: vi.fn().mockResolvedValue(empty) },
      refine: { list: vi.fn().mockResolvedValue(empty) },
      media: { notice: () => new URL('http://127.0.0.1:1/s/t/notice'), asset: (sha: string) => new URL(`http://127.0.0.1:1/s/t/media/assets/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/s/t/media/renders/${path.split('/').pop() ?? ''}`) },
    } as unknown as StudioClient);
  });
  afterEach(() => {
    useRenderStore.getState().stopPolling();
    setClient(null);
  });

  it('requests the chosen or reviewed model facts in either workspace', async () => {
    const readiness = vi.spyOn(getClient(), 'readiness');
    renderWithTheme(<Shell />);
    for (const workspace of ['compose', 'graph'] as const) {
      act(() => {
        useSessionStore.getState().chooseWorkspace(workspace);
        useComposerStore.getState().setModel(`Lightricks/selected-${workspace}`);
      });
      await waitFor(() => { expect(readiness).toHaveBeenLastCalledWith(`Lightricks/selected-${workspace}`); });
      await act(async () => { await useReadinessStore.getState().refresh(); });
      expect(readiness).toHaveBeenLastCalledWith(`Lightricks/selected-${workspace}`);
      act(() => {
        useComposerStore.setState({ plan: { plan_digest: 'p'.repeat(64), model: 'minimax/h3-ref', display_name: 'MiniMax H3', mode: 'ref2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'renderer' } });
      });
      await waitFor(() => { expect(readiness).toHaveBeenLastCalledWith('minimax/h3-ref'); });
      await act(async () => { await useReadinessStore.getState().refresh(); });
      expect(readiness).toHaveBeenLastCalledWith('minimax/h3-ref');
      act(() => { useComposerStore.getState().setPrompt('An edited shot clears the review.'); });
      await waitFor(() => { expect(readiness).toHaveBeenLastCalledWith(`Lightricks/selected-${workspace}`); });
    }
  });

  it.each(['compose', 'graph'] as const)('starts a new render from %s while keeping the model and workspace', async (workspace) => {
    const user = userEvent.setup();
    useSessionStore.setState({ view: workspace, workspace });
    useComposerStore.getState().load({ prompt: 'A previous shot', model: 'minimax/h3-int8', seed: 7, seconds: 4 }, []);
    renderWithTheme(<Shell />);
    // The draft holds a prompt, so the first press only asks.
    await user.click(screen.getByRole('button', { name: 'New render' }));
    expect(useComposerStore.getState().prompt).toBe('A previous shot');
    await user.click(screen.getByRole('button', { name: 'Discard this draft and start a new render' }));
    expect(useComposerStore.getState()).toMatchObject({ prompt: '', model: 'minimax/h3-int8', seed: null, seconds: null, plan: null });
    expect(useNoticesStore.getState().notices.some((notice) => notice.title === 'New render started')).toBe(true);
    expect(useSessionStore.getState()).toMatchObject({ view: workspace, workspace });
    expect(screen.getByRole('button', { name: 'New render' })).toBeInTheDocument();
  });

  it.each(['graph', 'library', 'renders'] as const)('names the MiniMax H3 license on the %s view', async (view) => {
    useSessionStore.setState({ view, workspace: view === 'graph' ? 'graph' : 'compose' });
    renderWithTheme(<Shell />);
    // The model license requires the name in every view, the graph and the Library included.
    expect(await screen.findByText(/MiniMax H3 license/)).toBeInTheDocument();
  });

  it('names the viewed take\'s license on its page, not the draft\'s', async () => {
    const ltxTake = { operation_id: 'ltx-take', state: 'succeeded' as const, submission: 'accepted' as const, submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input: { prompt: 'a fox', model: 'lightricks/ltx' } };
    setClient({
      readiness: vi.fn().mockResolvedValue({ ready: true, api_reachable: true, default_model: 'minimax/h3', video_models: ['minimax/h3', 'lightricks/ltx'], engines: [{ model: 'lightricks/ltx', family: 'ltx-2.5', display_name: 'LTX-2.5', license_name: 'LTX license', license_url: null, default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }], lanes: [] }),
      assets: { list: vi.fn().mockResolvedValue({ count: 0, assets: [] }) },
      render: { list: vi.fn().mockResolvedValue({ ...empty, operations: [ltxTake] }), marks: vi.fn().mockResolvedValue({ kept: [], deleted: [] }) },
      refine: { list: vi.fn().mockResolvedValue(empty) },
      takes: { list: vi.fn().mockResolvedValue({ kept: [], deleted: [] }) },
      media: { render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`), asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), notice: () => new URL('http://127.0.0.1:1/s/t/notice') },
    } as unknown as StudioClient);
    await act(async () => {
      await useReadinessStore.getState().refresh();
    });
    useRenderStore.setState({ rows: [ltxTake] });
    useSessionStore.setState({ view: 'detail', selectedRenderId: 'ltx-take' });
    renderWithTheme(<Shell />);
    // The draft is on H3; the page shows an LTX take, so both licenses show.
    expect(await screen.findByRole('button', { name: 'LTX-2.5 license' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'MiniMax H3 license' })).toBeInTheDocument();
    expect(screen.getByTestId('model')).toHaveTextContent('LTX-2.5');
    // A take that recorded no card is not given today's default.
    const legacy = { ...ltxTake, operation_id: 'legacy', input: { prompt: 'a fox' } };
    act(() => {
      useRenderStore.setState({ rows: [legacy] });
      useSessionStore.setState({ selectedRenderId: 'legacy' });
    });
    expect(screen.getByTestId('model')).toHaveTextContent('card not recorded');
    expect(screen.getByTestId('model')).not.toHaveTextContent('LTX');
    // An LTX take of its day that recorded no card still names LTX's license.
    act(() => {
      useRenderStore.setState({ rows: [{ ...legacy, input: { prompt: 'a fox', pipeline: 'distilled_two_stage' } }] });
    });
    expect(screen.getByRole('button', { name: 'LTX-2.5 license' })).toBeInTheDocument();
    // A plain take from after LTX arrived could have run on either: no badge
    // guesses, and both licenses show.
    act(() => {
      useRenderStore.setState({ rows: [{ ...legacy, submitted_at: LTX_ARRIVED_AT + 60 }] });
    });
    expect(screen.getByTestId('model')).toHaveTextContent(/^card not recorded/);
    expect(screen.getByRole('button', { name: 'LTX-2.5 license' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'MiniMax H3 license' })).toBeInTheDocument();
  });

  it('opens Settings on License from the footer each time, for a card without a license page', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    setClient({
      readiness: vi.fn().mockResolvedValue({
        ready: true,
        api_reachable: true,
        default_model: 'lightricks/ltx',
        video_models: ['lightricks/ltx'],
        engines: [{ model: 'lightricks/ltx', family: 'ltx-2.5', display_name: 'LTX-2.5 test', license_name: 'LTX license', license_url: null }],
        lanes: [],
      }),
      assets: { list: vi.fn().mockResolvedValue({ count: 0, assets: [] }) },
      render: { list: vi.fn().mockResolvedValue(empty) },
      refine: { list: vi.fn().mockResolvedValue(empty) },
      media: { notice: () => new URL('http://127.0.0.1:1/s/t/notice'), noticeText: vi.fn().mockResolvedValue('notice') },
    } as unknown as StudioClient);
    await act(async () => {
      await useReadinessStore.getState().refresh();
    });
    renderWithTheme(<Shell />);
    // The family's license is named, after MiniMax H3's, which every view keeps.
    const footer = await screen.findByRole('button', { name: 'LTX-2.5 license' });
    expect(screen.getByRole('button', { name: 'MiniMax H3 license' })).toBeInTheDocument();
    await user.click(footer);
    expect(await screen.findByRole('heading', { name: 'License' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Models' }));
    expect(screen.getByRole('heading', { name: 'Models' })).toBeInTheDocument();
    // Asking again returns to License, though Settings was already open.
    await user.click(screen.getByRole('button', { name: 'LTX-2.5 license' }));
    expect(await screen.findByRole('heading', { name: 'License' })).toBeInTheDocument();
    // The Settings tab itself still opens on Models.
    await user.click(screen.getByRole('button', { name: 'Compose' }));
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { name: 'Models' })).toBeInTheDocument();
  });

  // The compose screen is a large tree to mount under jsdom; this one takes longer than the default budget.
  it('shows the first run when nothing is rendered, names the fleet, and takes a suggestion into the draft', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    renderWithTheme(<Shell />);
    expect(await screen.findByRole('button', { name: /Rain on a harbour at night/ })).toBeInTheDocument();
    expect(screen.getByText('Nothing rendered yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ready · kite6 idle/ })).toBeInTheDocument();
    expect(screen.getByTestId('model')).toHaveTextContent('kite6');
    await user.click(screen.getByRole('button', { name: /A fox crossing fresh snow at dawn/ }));
    expect(useComposerStore.getState().prompt).toBe('A fox crossing fresh snow at dawn');
    // The first run gives way to the compose screen, with the prompt filled.
    expect(screen.queryByRole('button', { name: /Rain on a harbour at night/ })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Prompt' })).toHaveValue('A fox crossing fresh snow at dawn');
    // The hand-over put the caret after the text, ready to go on writing.
    const prompt = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Prompt' });
    expect(prompt).toHaveFocus();
    expect(prompt.selectionStart).toBe(prompt.value.length);
  });

  it('takes writing on the first run into the compose screen without losing the caret', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    renderWithTheme(<Shell />);
    expect(await screen.findByRole('button', { name: /Rain on a harbour at night/ })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'F');
    // The compose screen has the surface now; writing goes on there.
    expect(screen.queryByRole('button', { name: /Rain on a harbour at night/ })).toBeNull();
    await user.keyboard('ox');
    expect(useComposerStore.getState().prompt).toBe('Fox');
    expect(screen.queryByRole('button', { name: /Rain on a harbour at night/ })).toBeNull();
    const prompt = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Prompt' });
    expect(prompt).toHaveValue('Fox');
    expect(prompt).toHaveFocus();
    expect(prompt.selectionStart).toBe(3);
    // Leaving and returning does not steal the focus again.
    await user.click(screen.getByRole('button', { name: 'Renders' }));
    await user.click(screen.getByRole('button', { name: 'Compose' }));
    expect(screen.getByRole('textbox', { name: 'Prompt' })).not.toHaveFocus();
  });

  it('opens the reference picker from the first run on the role its chip names', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    renderWithTheme(<Shell />);
    expect(await screen.findByRole('button', { name: /Rain on a harbour at night/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ start frame' }));
    // The welcome gives way to compose, with the picker open on that role.
    expect(screen.queryByRole('button', { name: /Rain on a harbour at night/ })).toBeNull();
    expect(screen.getByRole('radio', { name: 'start frame' })).toBeChecked();
    // Leaving and returning does not open the picker again.
    await user.click(screen.getByRole('button', { name: 'Renders' }));
    await user.click(screen.getByRole('button', { name: 'Compose' }));
    expect(screen.queryByRole('radio', { name: 'start frame' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Rain on a harbour at night/ })).toBeNull();
  });

  it('opens the fleet popover from the first run, moves focus into it, and closes it on Escape', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Shell />);
    await screen.findByText('Nothing rendered yet');
    await user.click(screen.getByRole('button', { name: 'Details' }));
    const dialog = screen.getByRole('dialog', { name: 'Fleet' });
    expect(dialog.parentElement).toBe(document.activeElement);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Fleet' })).toBeNull();
  });

  it('switches screens from the tabs and opens the fleet popover', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Shell />);
    await screen.findByRole('button', { name: /Rain on a harbour at night/ });
    await user.click(screen.getByRole('button', { name: 'Library' }));
    expect(useSessionStore.getState().view).toBe('library');
    expect(screen.getByRole('heading', { name: 'Library' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ready · kite6 idle/ }));
    expect(screen.getByRole('dialog', { name: 'Fleet' })).toHaveTextContent('kite6');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Fleet' })).toBeNull();
  });

  it('shows crumbs back to where a take was opened, and keeps the tabs on the graph', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Shell />);
    await screen.findByRole('button', { name: /Rain on a harbour at night/ });
    act(() => {
      useSessionStore.getState().showView('renders');
      useSessionStore.getState().openRender('r1');
    });
    expect(screen.getByRole('navigation', { name: 'Breadcrumbs' })).toHaveTextContent('Renders');
    expect(screen.queryByRole('button', { name: 'Compose' })).toBeNull();
    act(() => {
      useSessionStore.getState().chooseWorkspace('graph');
    });
    // The graph is the Compose tab's workspace, not a page under it.
    expect(document.querySelector('[data-glow="false"]')).not.toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumbs' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Compose' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Graph' })).toBeInTheDocument();
    // A take opened from the graph leads back to the graph.
    act(() => {
      useSessionStore.getState().openRender('r1');
    });
    await user.click(screen.getByRole('button', { name: 'Graph' }));
    expect(useSessionStore.getState().view).toBe('graph');
    // Library and back through the Compose tab return to the chosen workspace.
    await user.click(screen.getByRole('button', { name: 'Library' }));
    await user.click(screen.getByRole('button', { name: 'Compose' }));
    expect(useSessionStore.getState().view).toBe('graph');
  });

  it('opens on the graph with the switch in reach, even with nothing rendered', async () => {
    act(() => {
      useSessionStore.setState({ view: 'graph', workspace: 'graph', returnView: 'graph' });
    });
    renderWithTheme(<Shell />);
    expect(await screen.findByRole('region', { name: 'Graph' })).toBeInTheDocument();
    expect(screen.queryByText('Nothing rendered yet')).toBeNull();
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Library' })).toBeInTheDocument();
  });

  it('counts the queued renders in the pill', async () => {
    renderWithTheme(<Shell />);
    await screen.findByRole('button', { name: /Rain on a harbour at night/ });
    act(() => {
      useRenderStore.setState({
        rows: [
          { operation_id: 'a', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input: { prompt: 'x' } },
          { operation_id: 'b', state: 'queued', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input: { prompt: 'y' } },
          { operation_id: 'c', state: 'queued', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input: { prompt: 'z' } },
        ],
      });
    });
    expect(screen.getByRole('button', { name: /rendering · 2 queued/ })).toBeInTheDocument();
  });
});
