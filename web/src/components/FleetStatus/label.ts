import type { FleetState } from './FleetStatus.types';

/** The fleet's word in the top bar; opens the fleet popover. */
export const fleetLabel = (state: FleetState, queued: number, hosts: number, host?: string): string => {
  if (state === 'rendering') {
    return queued > 0 ? `rendering · ${String(queued)} queued` : 'rendering';
  }
  if (state === 'offline') {
    return 'fleet offline';
  }
  if (state === 'checking') {
    return 'checking the fleet';
  }
  if (state === 'not-ready') {
    return 'not ready';
  }
  if (host !== undefined) {
    return `ready · ${host} idle`;
  }
  return `ready · ${String(hosts)} hosts idle`;
};
