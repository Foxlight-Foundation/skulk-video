/** `checking` before the first answer; `not-ready` when the host is reachable but cannot render. */
export type FleetState = 'ready' | 'rendering' | 'offline' | 'checking' | 'not-ready';

export interface FleetStatusProps {
  state?: FleetState;
  /** Renders waiting behind the running one. */
  queued?: number;
  /** Idle hosts, counted when ready. */
  hosts?: number;
  /** The one idle host, named instead of counted: `READY · KITE6 IDLE`. */
  host?: string | undefined;
  /** A quiet mono fact beside the pill: `2 HOSTS`. */
  meta?: string | undefined;
  /** Opens the fleet popover. */
  onClick: () => void;
  'data-testid'?: string;
}
