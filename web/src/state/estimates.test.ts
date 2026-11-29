import { beforeEach, describe, expect, it } from 'vitest';
import { useEstimatesStore } from './estimates';

describe('estimates store', () => {
  beforeEach(() => {
    useEstimatesStore.setState({ estimates: {} });
  });

  it('keeps a take\'s estimate and the first time it was seen rendering', () => {
    useEstimatesStore.getState().record('a', 240);
    useEstimatesStore.getState().markRunning('a', 1000);
    useEstimatesStore.getState().markRunning('a', 5000);
    expect(useEstimatesStore.getState().estimates.a).toEqual({ seconds: 240, runningSince: 1000 });
    // A take without an estimate has no clock to start.
    useEstimatesStore.getState().markRunning('b', 1000);
    expect(useEstimatesStore.getState().estimates.b).toBeUndefined();
  });

  it('keeps only the newest sixty-four', () => {
    for (let index = 0; index < 70; index += 1) useEstimatesStore.getState().record(`take-${String(index)}`, index);
    const kept = Object.keys(useEstimatesStore.getState().estimates);
    expect(kept).toHaveLength(64);
    expect(kept[0]).toBe('take-6');
  });

  it('sets the start back for a take first seen part way through', () => {
    useEstimatesStore.getState().record('a', 200);
    useEstimatesStore.getState().markRunning('a', 100_000, 0.5);
    // Half of a 200 s estimate is done, so it started 100 s earlier.
    expect(useEstimatesStore.getState().estimates.a?.runningSince).toBe(0);
  });
});
