import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { GraphState } from './graph.types';

/**
 * The graph's own arrangement: node positions, the selection and the folded
 * nodes. Positions and folds are this machine's, like the draft, and survive
 * a reload; the selection does not.
 */
export const useGraphStore = create<GraphState>()(
  persist(
    (set, get) => ({
      positions: {},
      selected: null,
      collapsed: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      setViewport: (viewport) => {
        set({ viewport });
      },
      counts: { nodes: 0, wires: 0 },
      setCounts: (counts) => {
        if (counts.nodes !== get().counts.nodes || counts.wires !== get().counts.wires) {
          set({ counts });
        }
      },
      move: (id, position) => {
        set({ positions: { ...get().positions, [id]: position } });
      },
      tidy: () => {
        set({ positions: {} });
      },
      select: (id) => {
        set({ selected: id });
      },
      toggleCollapsed: (id) => {
        const collapsed = get().collapsed;
        set({ collapsed: collapsed.includes(id) ? collapsed.filter((known) => known !== id) : [...collapsed, id] });
      },
      expanded: [],
      toggleExpanded: (id) => {
        const expanded = get().expanded;
        set({ expanded: expanded.includes(id) ? expanded.filter((known) => known !== id) : [...expanded, id] });
      },
    }),
    {
      name: 'skulk-studio-graph',
      version: 1,
      partialize: (state) => ({ positions: state.positions, collapsed: state.collapsed, expanded: state.expanded }),
    },
  ),
);
