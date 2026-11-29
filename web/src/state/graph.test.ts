import { beforeEach, describe, expect, it } from 'vitest';
import { useGraphStore } from './graph';

describe('graph store', () => {
  beforeEach(() => {
    useGraphStore.setState({ positions: {}, selected: null, collapsed: [], expanded: [], viewport: { x: 0, y: 0, zoom: 1 } });
    localStorage.removeItem('skulk-studio-graph');
  });

  it('keeps a moved node where it was put until tidy forgets it', () => {
    useGraphStore.getState().move('model', { x: 715, y: 132 });
    expect(useGraphStore.getState().positions).toEqual({ model: { x: 715, y: 132 } });
    useGraphStore.getState().tidy();
    expect(useGraphStore.getState().positions).toEqual({});
  });

  it('selects one node at a time and folds nodes by toggling', () => {
    useGraphStore.getState().select('intent');
    expect(useGraphStore.getState().selected).toBe('intent');
    useGraphStore.getState().select(null);
    expect(useGraphStore.getState().selected).toBeNull();
    useGraphStore.getState().toggleCollapsed('sources');
    useGraphStore.getState().toggleCollapsed('guide');
    expect(useGraphStore.getState().collapsed).toEqual(['sources', 'guide']);
    useGraphStore.getState().toggleCollapsed('sources');
    expect(useGraphStore.getState().collapsed).toEqual(['guide']);
    useGraphStore.getState().toggleExpanded('model');
    expect(useGraphStore.getState().expanded).toEqual(['model']);
    useGraphStore.getState().toggleExpanded('model');
    expect(useGraphStore.getState().expanded).toEqual([]);
    useGraphStore.getState().setCounts({ nodes: 7, wires: 6 });
    expect(useGraphStore.getState().counts).toEqual({ nodes: 7, wires: 6 });
  });

  it('persists positions and folds, never the selection or the view', () => {
    useGraphStore.getState().move('output', { x: 1100, y: 90 });
    useGraphStore.getState().toggleCollapsed('sources');
    useGraphStore.getState().select('output');
    useGraphStore.getState().setViewport({ x: -40, y: 12, zoom: 0.8 });
    expect(useGraphStore.getState().viewport).toEqual({ x: -40, y: 12, zoom: 0.8 });
    const kept = JSON.parse(localStorage.getItem('skulk-studio-graph') ?? '{}') as { state: Record<string, unknown> };
    expect(kept.state).toEqual({ positions: { output: { x: 1100, y: 90 } }, collapsed: ['sources'], expanded: [] });
  });
});
