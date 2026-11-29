import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../../api/instance';
import type { StudioClient } from '../../api';
import { GESTURE_MS, useAssetsStore, useComposerStore, useGraphStore, useHistoryStore, useReadinessStore, useRefinerStore, useRenderStore, useSessionStore } from '../../state';
import { renderWithTheme } from '../../test/render';
import { Compose } from '../Compose/Compose';
import { Graph } from './Graph';

/**
 * Compose and the graph are two views of one shot document: what is edited
 * in one is what the other shows, and the history is one history.
 */
describe('compose and graph parity', () => {
  beforeEach(() => {
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], expanded: [], viewport: { x: 0, y: 0, zoom: 1 } });
    useComposerStore.getState().reset();
    useHistoryStore.getState().clear();
    useRefinerStore.getState().dismiss();
    useRenderStore.setState({ rows: [] });
    useAssetsStore.setState({ assets: [], count: 0, truncated: false, uploading: 0, error: null });
    useSessionStore.setState({ view: 'graph' });
    useReadinessStore.setState({
      report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', default_host: 'kite6', video_models: ['minimax/h3-int8'], clip_seconds: [4, 15], lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }] },
    });
    setClient({ plan: vi.fn(), refine: { list: vi.fn().mockResolvedValue({ operations: [], next_offset: null, active: 0, outstanding: 0 }) }, render: { list: vi.fn().mockResolvedValue({ operations: [], next_offset: null, active: 0, outstanding: 0 }) }, media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`) } } as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('shows in compose what the graph edited, and the other way round', async () => {
    const user = userEvent.setup();
    const graph = renderWithTheme(<Graph />);
    await user.click(screen.getByRole('button', { name: 'Edit prompt' }));
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'A red fox at dawn.');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Edit MODE' }));
    await user.click(screen.getByRole('radio', { name: 'frames' }));
    await user.keyboard('{Escape}');
    graph.unmount();
    useSessionStore.setState({ view: 'compose' });
    const compose = renderWithTheme(<Compose />);
    expect(screen.getByRole('textbox', { name: 'Prompt' })).toHaveValue('A red fox at dawn.');
    expect(screen.getByRole('button', { name: /^mode/ })).toHaveTextContent('frames');
    // An edit in compose, then back to the graph: the same document, and the
    // same history, so the graph can step the compose edit back. The pause
    // keeps the audio edit out of the mode edit's gesture on a fast runner.
    await new Promise((resolve) => setTimeout(resolve, GESTURE_MS + 10));
    await user.click(screen.getByRole('button', { name: /^audio/ }));
    await user.click(screen.getByRole('switch', { name: 'Generate audio' }));
    expect(useComposerStore.getState().audio).toBe(false);
    compose.unmount();
    useSessionStore.setState({ view: 'graph' });
    renderWithTheme(<Graph />);
    expect(screen.getByRole('group', { name: 'INTENT' })).toHaveTextContent('A red fox at dawn.');
    expect(screen.getByRole('group', { name: 'MODEL' })).toHaveTextContent('frames');
    expect(screen.getByRole('group', { name: 'MODEL' })).toHaveTextContent('silent');
    await user.keyboard('{Meta>}z{/Meta}');
    expect(useComposerStore.getState().audio).toBe(true);
    expect(useComposerStore.getState().mode).toBe('fl2va');
  });
});
