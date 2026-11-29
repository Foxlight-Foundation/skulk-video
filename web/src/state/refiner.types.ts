import type { RefineRequest, RefineResult, Status } from '../api';

export interface RefinerState {
  /** The refinement in flight or last shown. */
  operationId: string | null;
  status: Status<RefineRequest, RefineResult> | null;
  /** The whole rewritten prompt, fetched when the result was cut. */
  refined: string | null;
  /** The prompt the refinement started from, for the diff. */
  mine: string;
  error: string | null;
  /** Starts a refinement of the request; a fresh id runs it even for a repeated input. */
  start: (request: RefineRequest) => Promise<void>;
  /** Follows the refinement to its end on the refine cadence. */
  poll: () => Promise<void>;
  cancel: () => Promise<void>;
  /** Shows a finished refinement from the history. */
  show: (operationId: string) => Promise<void>;
  dismiss: () => void;
}
