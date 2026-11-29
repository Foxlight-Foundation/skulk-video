import type { OperationLog, Page, Plan, Status, TakesReport } from '../api';

/** Which of the child's two operation routes a store speaks. */
export type OperationScope = 'render' | 'refine';

export interface OperationsState<Input, Result> {
  /** Every row seen, newest first, with recorded inputs and results once hydrated. */
  rows: Status<Input, Result>[];
  /** Rows the child still counts as active or outstanding, from the last page. */
  active: number;
  outstanding: number;
  loading: boolean;
  /** The last refusal or failure, for a toast. */
  error: string | null;
  /** Unix milliseconds of the last listing. */
  listedAt: number | null;
  /** A batch the listing could not follow to its end; its group is partial. */
  partialBatch: string | null;
  /** Every listed row has its record; sweep membership can be trusted. */
  settled: boolean;
  /** Lists the newest pages and hydrates rows that lack their input or result. */
  refresh: () => Promise<void>;
  /** Fetches one row in full and merges it. */
  hydrate: (operationId: string) => Promise<Status<Input, Result> | null>;
  /** Starts an operation; a fresh id runs the same input again. */
  start: (input: Input, operationId?: string) => Promise<Status<Input, Result>>;
  cancel: (operationId: string) => Promise<Status<Input, Result>>;
  /** Remove a take's clip and thumbnail; it leaves the listing. */
  remove: (operationId: string) => Promise<TakesReport>;
  /** Keep a take from the journal's pruning, or release it. */
  keep: (operationId: string, kept: boolean) => Promise<TakesReport>;
  /** Takes the operator asked to keep, as the child last reported them. */
  kept: Set<string>;
  /** Takes the child reports deleted; they never return to the listing. */
  forgotten: Set<string>;
  /** Render jobs whose clips the child removed to make room; their takes read "clip removed". */
  pruned: Set<string>;
  /** Reads the child's marks, so a reloaded page knows what was deleted. */
  marks: () => Promise<void>;
  plan: (input: Input) => Promise<Plan<Input>>;
  log: (operationId: string, offset?: number) => Promise<OperationLog>;
  /** Keeps refreshing while any row is active; stops itself when none is. */
  startPolling: () => void;
  stopPolling: () => void;
  polling: boolean;
}

/** The page the child answers, re-exported for the store's callers. */
export type OperationsPage<Input, Result> = Page<Input, Result>;
