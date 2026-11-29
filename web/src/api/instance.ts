import type { StudioClient } from './client.types';

let current: StudioClient | null = null;

/**
 * The one client the stores speak through. The app sets it once at start
 * from the page URL; tests set a fake. Stores never construct their own.
 */
export const setClient = (client: StudioClient | null): void => {
  current = client;
};

/** The configured client; throws when the app has not set one. */
export const getClient = (): StudioClient => {
  if (current === null) {
    throw new Error('the studio client is not configured');
  }
  return current;
};
