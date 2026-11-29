import type { ReadinessReport } from '../api';

/** The fleet's word in the top bar. */
export type FleetWord = 'rendering' | 'ready' | 'not-ready' | 'unreachable' | 'checking';

export interface ReadinessState {
  report: ReadinessReport | null;
  /** Card whose metadata subsequent cadence refreshes keep requesting. */
  requestedModel: string | null;
  /** The studio itself did not answer. */
  unreachable: boolean;
  checking: boolean;
  /** Unix milliseconds of the last answer. */
  checkedAt: number | null;
  refresh: (model?: string | null) => Promise<void>;
}
