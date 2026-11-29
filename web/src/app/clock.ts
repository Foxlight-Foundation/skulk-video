import { useSyncExternalStore } from 'react';

// A one-second clock as an external store, so elapsed times and ages tick
// without a component reading the time during render.
let tick = Date.now();
const listeners = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | null = null;

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  if (ticker === null) {
    ticker = setInterval(() => {
      tick = Date.now();
      for (const each of listeners) {
        each();
      }
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && ticker !== null) {
      clearInterval(ticker);
      ticker = null;
    }
  };
};

/** The time, in milliseconds, refreshed once a second while anything reads it. */
export const useNow = (): number => useSyncExternalStore(subscribe, () => tick);
