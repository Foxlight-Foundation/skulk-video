import type { FleetState } from '../FleetStatus';

export interface FleetCardProps {
  state?: FleetState;
  /** The headline: `Fleet ready`. */
  title: string;
  /** Mono summary: `kite6 · MiniMax H3 int8 resident · kite5 idle`. */
  summary: string;
  /** Opens the fleet popover; the `DETAILS` link shows only with it. */
  onDetails?: (() => void) | undefined;
  'data-testid'?: string;
}
