import { create } from 'zustand';
import { getClient } from '../api/instance';
import { StudioApiError, type RefineRequest, type RefineResult, type Status } from '../api';

type RefineStatus = Status<RefineRequest, RefineResult>;
import { POLL_MS, useRefineStore } from './operations';
import type { RefinerState } from './refiner.types';
import { randomId } from './sweeps';

const message = (error: unknown): string => (error instanceof StudioApiError || error instanceof Error ? error.message : 'the studio did not answer');

let timer: ReturnType<typeof setTimeout> | null = null;

// Each start takes a ticket; an answer installs only while its start is the latest.
let invocation = 0;

const stop = (): void => {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
};

/** The prompt refinement being followed: its status, and the whole rewrite when it lands. */
export const useRefinerStore = create<RefinerState>()((set, get) => {
  const finish = async (): Promise<void> => {
    const status = get().status;
    if (status === null || status.state !== 'succeeded' || status.result === undefined || status.result === null) {
      return;
    }
    const result = status.result;
    if (result.truncated === true) {
      try {
        const whole = await getClient().media.refinement(status.operation_id);
        // The selection may have moved on while the whole prompt was fetched.
        if (get().operationId === status.operation_id) {
          set({ refined: whole });
        }
        return;
      } catch (error: unknown) {
        if (get().operationId === status.operation_id) {
          set({ error: message(error) });
        }
      }
    }
    if (get().operationId === status.operation_id) {
      set({ refined: result.prompt });
    }
  };

  const schedule = (): void => {
    timer = setTimeout(() => {
      timer = null;
      void get().poll();
    }, POLL_MS.refine);
  };

  /** Installs an answer for the selected operation: keeps following it while active, finishes it when terminal. */
  const settle = async (status: RefineStatus): Promise<void> => {
    set({ status });
    if (status.state === 'queued' || status.state === 'running') {
      schedule();
      return;
    }
    await finish();
  };

  return {
    operationId: null,
    status: null,
    refined: null,
    mine: '',
    error: null,

    start: async (request) => {
      const mine = ++invocation;
      stop();
      set({ operationId: null, status: null, refined: null, mine: request.prompt, error: null });
      try {
        // A fresh id: without one the child keys the run by the input's digest
        // and hands back the finished or failed record instead of running again.
        const status = await useRefineStore.getState().start(request, randomId());
        if (mine !== invocation) {
          return;
        }
        set({ operationId: status.operation_id, status });
        await get().poll();
      } catch (error: unknown) {
        if (mine === invocation) {
          set({ error: message(error) });
        }
      }
    },

    poll: async () => {
      stop();
      const id = get().operationId;
      if (id === null) {
        return;
      }
      const status = await useRefineStore.getState().hydrate(id);
      // A dismiss, a show or another start may have moved on meanwhile; a late
      // answer for the old operation is dropped.
      if (get().operationId !== id) {
        return;
      }
      if (status === null) {
        // The status request failed; try again on the cadence.
        schedule();
        return;
      }
      await settle(status);
    },

    cancel: async () => {
      const id = get().operationId;
      if (id === null) {
        return;
      }
      stop();
      try {
        const status = await useRefineStore.getState().cancel(id);
        // The selection may have moved on while the child was cancelling. An
        // acknowledged cancel may still be active; it is followed like a poll.
        if (get().operationId === id) {
          await settle(status);
        }
      } catch (error: unknown) {
        if (get().operationId === id) {
          set({ error: message(error) });
          // The run may still be going; keep following it.
          const current = get().status;
          if (current !== null && (current.state === 'queued' || current.state === 'running')) {
            schedule();
          }
        }
      }
    },

    show: async (operationId) => {
      invocation += 1;
      stop();
      set({ operationId, status: null, refined: null, error: null, mine: '' });
      await get().poll();
      const shown = get().status;
      if (shown !== null && get().operationId === operationId) {
        // The diff is against the prompt this refinement started from.
        set({ mine: shown.input?.prompt ?? '' });
      }
    },

    dismiss: () => {
      invocation += 1;
      stop();
      set({ operationId: null, status: null, refined: null, error: null });
    },
  };
});
