/** One take's plan estimate and when it was first seen rendering. */
export interface Estimate {
  /** The plan's estimated render time in seconds. */
  seconds: number;
  /** Epoch milliseconds when the page first saw the take running. */
  runningSince?: number | undefined;
}

export interface EstimatesState {
  /** Estimates by operation id, newest last. */
  estimates: Record<string, Estimate>;
  /** Keeps the plan's estimate for a take that has just started. */
  record: (operationId: string, seconds: number) => void;
  /**
   * Notes when a take with an estimate was first seen rendering; later calls
   * change nothing. `progress`, when the take is already part way, sets the
   * start back by that share of the estimate.
   */
  markRunning: (operationId: string, at: number, progress?: number) => void;
}
