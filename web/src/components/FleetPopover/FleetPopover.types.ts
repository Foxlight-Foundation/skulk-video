export interface FleetHost {
  name: string;
  /** Engine backend tag: `comfy-cuda`. */
  backend: string;
  /** The model resident on the host, if any: `MiniMax H3 int8`. */
  resident?: string | undefined;
  /** Memory in use, when known: `18.2/24 GB`. */
  vram?: string | undefined;
  /** The job the host runs now: `SHOT 01`. */
  job?: string | undefined;
  offline?: boolean;
}

export interface FleetPopoverProps {
  hosts: readonly FleetHost[];
  /** Label of the place action for an idle host; `Place MiniMax H3` by default. */
  placeLabel?: string;
  /** Offered on an idle host with nothing resident. */
  onPlace?: ((host: FleetHost) => void) | undefined;
  'data-testid'?: string;
}
