import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { EstimatesState } from './estimates.types';

/** How many takes' estimates this browser keeps; the oldest go first. */
const KEPT = 64;

/**
 * The plan's estimate for each take this page started, and when it was
 * first seen rendering, so a running take can say how long it has left. The
 * operation status carries no estimate, so the page keeps its own, bounded,
 * in this browser like the draft.
 */
export const useEstimatesStore = create<EstimatesState>()(
  persist(
    (set, get) => ({
      estimates: {},
      record: (operationId, seconds) => {
        const entries = Object.entries({ ...get().estimates, [operationId]: { seconds } });
        set({ estimates: Object.fromEntries(entries.slice(-KEPT)) });
      },
      markRunning: (operationId, at, progress = 0) => {
        const estimate = get().estimates[operationId];
        if (estimate === undefined || estimate.runningSince !== undefined) return;
        // A take first seen part way through (after a reload) started earlier:
        // its start is set back by the share of the estimate already done.
        const done = Math.min(1, Math.max(0, progress)) * estimate.seconds * 1000;
        set({ estimates: { ...get().estimates, [operationId]: { ...estimate, runningSince: at - done } } });
      },
    }),
    { name: 'skulk-studio-estimates', version: 1 },
  ),
);
