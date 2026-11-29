import { create } from 'zustand';
import type { StoreApi, UseBoundStore } from 'zustand';
import { getClient } from '../api/instance';
import { type OperationStatus, type RefineRequest, type RefineResult, type RenderRequest, type RenderResult, type Status, StudioApiError, type TakesReport } from '../api';
import type { OperationScope, OperationsState } from './operations.types';

/**
 * SDK operation semantics projected into UI state. The child owns durable work;
 * this store only observes it. A queued start is not success, and an interrupted
 * accepted job may still be running remotely, so it remains active/cancellable.
 * Listings omit large inputs/results; hydrate records once and retain those
 * facts when compact listings arrive. Polling cadence and listing depth are
 * Studio choices, not requirements of the SDK.
 */

/** How many listing pages a refresh walks, so a sweep behind newer renders stays whole. */
const PAGES: Record<OperationScope, number> = { render: 4, refine: 1 };

/** How many more pages a refresh follows a batch that straddles the last one. */
const BATCH_FOLLOW_PAGES = 2;

const batchOf = (row: { input?: unknown }): string | null => {
  const input = row.input;
  if (typeof input !== 'object' || input === null) {
    return null;
  }
  const batch = (input as { batch?: unknown }).batch;
  return typeof batch === 'string' ? batch : null;
};

/** Milliseconds between refreshes while something is active. */
export const POLL_MS: Record<OperationScope, number> = { render: 3000, refine: 2000 };

/** A row still going: queued, running, or interrupted with an accepted submission. */
export const isActive = (row: Pick<OperationStatus, 'state' | 'submission'>): boolean =>
  row.state === 'queued' || row.state === 'running' || (row.state === 'interrupted' && row.submission === 'accepted');

/** A row the child can still be asked to stop. */
export const isCancellable = (row: Pick<OperationStatus, 'state' | 'submission'>): boolean => isActive(row);


const message = (error: unknown): string => (error instanceof StudioApiError || error instanceof Error ? error.message : 'the studio did not answer');

/**
 * One operation route as a store: the rows the child lists, hydrated with
 * their inputs and results, refreshed on a cadence while work is in flight.
 * The record cache keeps hydration to one request per row.
 */
export const createOperationsStore = <Input, Result>(scope: OperationScope): UseBoundStore<StoreApi<OperationsState<Input, Result>>> => {
  const full = new Map<string, { input: Input | null | undefined; result: Result | null | undefined }>();
  // The state each row was last hydrated in: a row is fetched again only when
  // it was never fetched, or has since succeeded without a result in hand. An
  // input the child omits (beyond the echo bound) is asked for once, not on
  // every refresh.
  const hydratedIn = new Map<string, OperationStatus['state']>();
  const needsHydration = (row: Status<Input, Result>): boolean => {
    const seen = hydratedIn.get(row.operation_id);
    if (seen === undefined) {
      return true;
    }
    return row.state === 'succeeded' && seen !== 'succeeded' && (row.result === undefined || row.result === null);
  };
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Listings in flight are numbered; only the newest may publish, so an
  // older answer cannot put back a row the newer one saw settle.
  let generation = 0;

  const merge = (row: Status<Input, Result>): Status<Input, Result> => {
    const known = full.get(row.operation_id);
    if (known === undefined) {
      return row;
    }
    return { ...row, input: known.input, result: known.result };
  };

  return create<OperationsState<Input, Result>>()((set, get) => {
    const route = () => getClient()[scope] as unknown as {
      list: (offset?: number) => Promise<{ operations: Status<Input, Result>[]; next_offset?: number | null; active: number; outstanding: number }>;
      status: (id: string) => Promise<Status<Input, Result>>;
      start: (input: Input, id?: string) => Promise<Status<Input, Result>>;
      cancel: (id: string) => Promise<Status<Input, Result>>;
      plan: OperationsState<Input, Result>['plan'];
      log: OperationsState<Input, Result>['log'];
    };

    // A status may omit the input (beyond the echo bound) or not yet carry
    // a result; what the store already knows is never replaced by nothing.
    const remember = (row: Status<Input, Result>): void => {
      const known = full.get(row.operation_id);
      full.set(row.operation_id, {
        input: row.input ?? known?.input,
        result: row.result ?? known?.result,
      });
    };

    // The batch of the last listed row. Listings omit inputs, so an unknown
    // edge row is hydrated first; the record is kept for the merge after.
    const edgeBatch = async (rows: readonly Status<Input, Result>[]): Promise<string | null> => {
      const edge = rows[rows.length - 1];
      if (edge === undefined) {
        return null;
      }
      if (!hydratedIn.has(edge.operation_id)) {
        await get().hydrate(edge.operation_id);
      }
      return batchOf(merge(edge));
    };

    const upsert = (row: Status<Input, Result>): void => {
      const rows = get().rows;
      const index = rows.findIndex((known) => known.operation_id === row.operation_id);
      set({ rows: index === -1 ? [row, ...rows] : rows.map((known, at) => (at === index ? row : known)) });
    };

    /** Takes the child's marks: deleted takes leave the listing, kept ones are named. */
    const applyMarks = (report: TakesReport): void => {
      const forgotten = new Set([...get().forgotten, ...(report.deleted ?? [])]);
      set({
        forgotten,
        kept: new Set(report.kept ?? []),
        pruned: new Set(report.pruned ?? []),
        rows: get().rows.filter((row) => !forgotten.has(row.operation_id)),
      });
    };

    /** The child's record of one operation, or null with the error kept. */
    const fetchRecord = async (operationId: string): Promise<Status<Input, Result> | null> => {
      try {
        return await route().status(operationId);
      } catch (error: unknown) {
        set({ error: message(error) });
        return null;
      }
    };

    /** Installs a fetched record: remembered, marked hydrated, merged into the rows. */
    const install = (answered: Status<Input, Result>): Status<Input, Result> => {
      if (get().forgotten.has(answered.operation_id)) {
        return merge(answered);
      }
      remember(answered);
      hydratedIn.set(answered.operation_id, answered.state);
      const row = merge(answered);
      upsert(row);
      return row;
    };

    const schedule = (): void => {
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        if (get().polling) {
          void get().refresh();
        }
      }, POLL_MS[scope]);
    };

    return {
      rows: [],
      active: 0,
      outstanding: 0,
      loading: false,
      error: null,
      listedAt: null,
      partialBatch: null,
      settled: false,
      polling: false,
      kept: new Set<string>(),
      pruned: new Set<string>(),
      // Takes the child reports deleted. It is store state rather than
      // closure state so a reset clears it with everything else.
      forgotten: new Set<string>(),

      refresh: async () => {
        generation += 1;
        const mine = generation;
        set({ loading: true, settled: false });
        let unresolved = false;
        // Rows known before this listing began; a row that appears meanwhile
        // (a start) and is not in the answer is kept ahead of it.
        const known = new Set(get().rows.map((row) => row.operation_id));
        try {
          const rows: Status<Input, Result>[] = [];
          let offset: number | undefined = undefined;
          let active = 0;
          let outstanding = 0;
          let more = false;
          let pages = 0;
          let limit = PAGES[scope];
          while (pages < limit) {
            const listing = await route().list(offset);
            pages += 1;
            rows.push(...listing.operations);
            active = listing.active;
            outstanding = listing.outstanding;
            more = listing.next_offset !== null && listing.next_offset !== undefined;
            if (!more) {
              break;
            }
            offset = listing.next_offset ?? undefined;
            // A batch straddling the last page is followed for a bounded
            // number of pages so its group is whole; past that it is partial.
            if (pages === limit && (await edgeBatch(rows)) !== null && limit < PAGES[scope] + BATCH_FOLLOW_PAGES) {
              limit += 1;
            }
          }
          if (mine !== generation) {
            return;
          }
          const partialBatch = more ? await edgeBatch(rows) : null;
          const listed = new Set(rows.map((row) => row.operation_id));
          const forgotten = get().forgotten;
          const meanwhile = get().rows.filter((row) => !known.has(row.operation_id) && !listed.has(row.operation_id));
          // A take the operator removed does not return with the next listing.
          set({
            rows: [...meanwhile, ...rows.map(merge)].filter((row) => !forgotten.has(row.operation_id)),
            active,
            outstanding,
            loading: false,
            error: null,
            listedAt: Date.now(),
            partialBatch,
          });
          for (const row of rows) {
            if (mine !== generation) {
              return;
            }
            if (!needsHydration(merge(row))) {
              continue;
            }
            const answered = await fetchRecord(row.operation_id);
            // A newer listing may have published while this record was
            // fetched; its answer is not installed over the newer rows.
            if (mine !== generation) {
              return;
            }
            if (answered === null) {
              // The record could not be fetched; the next refresh asks again.
              unresolved = true;
            } else {
              install(answered);
            }
          }
          set({ settled: !unresolved });
        } catch (error: unknown) {
          if (mine !== generation) {
            return;
          }
          set({ loading: false, error: message(error) });
          // A failed listing says nothing about idleness; try again on the
          // cadence rather than stopping, so a transient failure at boot
          // does not leave the page unrefreshed.
          if (get().polling) {
            schedule();
          }
          return;
        }
        if (mine !== generation) {
          return;
        }
        if (get().polling) {
          // An active or outstanding operation beyond the fetched depth is
          // still counted by the child; the aggregates keep the timer alive too.
          if (unresolved || get().active > 0 || get().outstanding > 0 || get().rows.some(isActive)) {
            schedule();
          } else {
            set({ polling: false });
          }
        }
      },

      hydrate: async (operationId) => {
        if (get().forgotten.has(operationId)) {
          // The record of what ran outlives the take; a deleted one is not
          // fetched back into the listing by a view asking after it.
          return null;
        }
        const answered = await fetchRecord(operationId);
        return answered === null ? null : install(answered);
      },

      start: async (input, operationId) => {
        const row = await route().start(input, operationId);
        // The child answers a start with its input but not yet a result;
        // hold the input so the row never needs hydration for it.
        const withInput = { ...row, input: row.input ?? input };
        remember(withInput);
        hydratedIn.set(row.operation_id, row.state);
        upsert(withInput);
        // The poller stops itself when nothing is active; a new active row
        // brings it back so the start is followed to its end.
        if (isActive(withInput) && !get().polling) {
          set({ polling: true });
          schedule();
        }
        return withInput;
      },

      cancel: async (operationId) => {
        const row = await route().cancel(operationId);
        upsert(merge(row));
        return row;
      },

      remove: async (operationId) => {
        // The child keeps the record of what ran; the take's artifacts are
        // gone, so it leaves the listing here and does not come back.
        const report = await getClient().takes.remove(operationId);
        applyMarks(report);
        return report;
      },

      keep: async (operationId, kept) => {
        const report = await getClient().takes.keep(operationId, kept);
        applyMarks(report);
        return report;
      },

      marks: async () => {
        // A page that has just loaded asks once, so a take deleted in an
        // earlier session is not shown again as a take with no clip.
        try {
          applyMarks(await getClient().takes.list());
        } catch (error: unknown) {
          // Boot calls this and does not wait for it; a refused read leaves
          // the listing as the child sent it rather than failing the page.
          set({ error: message(error) });
        }
      },

      plan: (input) => route().plan(input),
      log: (operationId, offset) => route().log(operationId, offset),

      startPolling: () => {
        if (get().polling) {
          return;
        }
        set({ polling: true });
        void get().refresh();
      },

      stopPolling: () => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        set({ polling: false });
      },
    };
  });
};

/** The render operations of this studio. */
export const useRenderStore = createOperationsStore<RenderRequest, RenderResult>('render');

/** The prompt refinements of this studio. */
export const useRefineStore = createOperationsStore<RefineRequest, RefineResult>('refine');
