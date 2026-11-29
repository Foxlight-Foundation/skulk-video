import { useEffect } from 'react';
import { useAssetsStore, useEstimatesStore, useReadinessStore, useRefineStore, useRenderStore, isActive } from '../state';
import { tellOutcomes } from './outcomes';

/** Milliseconds between readiness checks while the page is open. */
export const READINESS_MS = 30000;

/**
 * Milliseconds between listings while nothing is in flight. Polling stops when
 * the page's renders settle, so a take started from another browser, or the
 * child, would otherwise appear only on a reload.
 */
export const IDLE_LIST_MS = 60000;

/**
 * Brings the page to life: the first readiness answer, the asset library,
 * the child's take marks, the render and refine listings with their
 * polling, readiness again every half minute and whenever the set of
 * active renders changes (a start, a finish), as the transition page did,
 * and a notice when a take this page saw in flight finishes or fails. While
 * idle the renders are listed every minute and whenever the page is looked at.
 */
export const useStudioBoot = (): void => {
  useEffect(() => {
    void useReadinessStore.getState().refresh();
    void useAssetsStore.getState().refresh();
    // The child's marks come first: a take deleted in an earlier session must
    // not reappear in this one's listing as a row with no clip behind it.
    void useRenderStore.getState().marks();
    useRenderStore.getState().startPolling();
    useRefineStore.getState().startPolling();
    const interval = setInterval(() => {
      void useReadinessStore.getState().refresh();
    }, READINESS_MS);
    // An idle page lists slowly, and at once when it is looked at again;
    // either brings the quick poll back if something is now in flight.
    const idle = setInterval(() => {
      useRenderStore.getState().startPolling();
    }, IDLE_LIST_MS);
    const onLook = (): void => {
      if (document.visibilityState === 'visible') useRenderStore.getState().startPolling();
    };
    window.addEventListener('focus', onLook);
    document.addEventListener('visibilitychange', onLook);
    let activeKey = '';
    const unsubscribe = useRenderStore.subscribe((state, previous) => {
      // A take that finishes or fails while the person is elsewhere is told,
      // and one first seen rendering starts its time-left clock.
      if (state.rows !== previous.rows) {
        tellOutcomes(previous.rows, state.rows);
        // A collected take may have pushed an old clip out; the marks say which.
        const finished = state.rows.some((row) => row.state === 'succeeded' && previous.rows.some((before) => before.operation_id === row.operation_id && before.state !== 'succeeded'));
        if (finished) void useRenderStore.getState().marks();
        for (const row of state.rows) {
          if (row.state === 'running') useEstimatesStore.getState().markRunning(row.operation_id, Date.now(), row.progress ?? 0);
        }
      }
      const key = state.rows
        .filter(isActive)
        .map((row) => row.operation_id)
        .join(',');
      if (key !== activeKey) {
        activeKey = key;
        void useReadinessStore.getState().refresh();
      }
    });
    return () => {
      clearInterval(interval);
      clearInterval(idle);
      window.removeEventListener('focus', onLook);
      document.removeEventListener('visibilitychange', onLook);
      unsubscribe();
      useRenderStore.getState().stopPolling();
      useRefineStore.getState().stopPolling();
    };
  }, []);
};
