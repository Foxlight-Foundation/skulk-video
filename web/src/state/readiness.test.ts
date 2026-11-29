import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { ReadinessReport, StudioClient } from '../api';
import { fleetWord, isLtxCard, laneCount, takeFamily, useReadinessStore } from './readiness';

const ready: ReadinessReport = { ready: true, api_reachable: true, lanes: [{ node: 'kite6', backends: ['comfy-cuda'] }] };

describe('readiness store', () => {
  beforeEach(() => {
    useReadinessStore.setState({ report: null, requestedModel: null, unreachable: false, checking: false, checkedAt: null });
  });
  afterEach(() => {
    setClient(null);
  });

  it('refreshes from the client and records the answer', async () => {
    const readiness = vi.fn().mockResolvedValue(ready);
    setClient({ readiness } as unknown as StudioClient);
    await useReadinessStore.getState().refresh();
    expect(readiness).toHaveBeenCalledTimes(1);
    expect(useReadinessStore.getState().report).toEqual(ready);
    expect(useReadinessStore.getState().unreachable).toBe(false);
    expect(useReadinessStore.getState().checkedAt).not.toBeNull();
  });

  it('keeps requesting the selected card on cadence and clears it for automatic selection', async () => {
    const readiness = vi.fn().mockResolvedValue(ready);
    setClient({ readiness } as unknown as StudioClient);
    await useReadinessStore.getState().refresh('motion');
    await useReadinessStore.getState().refresh();
    await useReadinessStore.getState().refresh(null);
    expect(readiness.mock.calls.map((call: unknown[]) => call[0])).toEqual(['motion', 'motion', null]);
  });

  it('marks the studio unreachable when the client throws and keeps the last report', async () => {
    useReadinessStore.setState({ report: ready });
    setClient({ readiness: vi.fn().mockRejectedValue(new Error('gone')) } as unknown as StudioClient);
    await useReadinessStore.getState().refresh();
    expect(useReadinessStore.getState().unreachable).toBe(true);
    expect(useReadinessStore.getState().report).toEqual(ready);
  });

  it('words the fleet the way the page does', () => {
    expect(fleetWord(null, false, 0)).toBe('checking');
    expect(fleetWord(null, true, 0)).toBe('unreachable');
    expect(fleetWord(ready, false, 0)).toBe('ready');
    expect(fleetWord(ready, false, 1)).toBe('rendering');
    expect(fleetWord({ ...ready, busy: true }, false, 0)).toBe('rendering');
    expect(fleetWord({ ready: false, api_reachable: true, reasons: ['no MiniMax H3 card to render on'] }, false, 0)).toBe('not-ready');
    expect(fleetWord({ ready: false, api_reachable: false }, false, 0)).toBe('unreachable');
    // The word answers for the card the shot is on, not only the default.
    const fleet: ReadinessReport = { ready: true, api_reachable: true, default_model: 'minimax/h3', lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3', 'ltx'] }] };
    expect(fleetWord(fleet, false, 0, 'ltx')).toBe('ready');
    expect(fleetWord(fleet, false, 0, 'ltx-unplaced')).toBe('not-ready');
    expect(fleetWord({ ...fleet, ready: false }, false, 0, 'ltx')).toBe('ready');
    expect(fleetWord({ ...fleet, busy: true }, false, 0, 'ltx')).toBe('ready');
    expect(fleetWord(fleet, false, 1, 'ltx')).toBe('rendering');
    expect(fleetWord(fleet, false, 0, 'minimax/h3')).toBe('ready');
    expect(laneCount(ready)).toBe(1);
    expect(laneCount(null)).toBe(0);
  });

  it('lets only the latest refresh write, so an older failure cannot undo a newer answer', async () => {
    let failOld: (error: Error) => void = () => undefined;
    const readiness = vi
      .fn()
      .mockImplementationOnce(() => new Promise<ReadinessReport>((_, reject) => { failOld = reject; }))
      .mockResolvedValueOnce(ready);
    setClient({ readiness } as unknown as StudioClient);
    const old = useReadinessStore.getState().refresh();
    await useReadinessStore.getState().refresh();
    expect(useReadinessStore.getState().unreachable).toBe(false);
    failOld(new Error('gone'));
    await old;
    expect(useReadinessStore.getState().unreachable).toBe(false);
    expect(useReadinessStore.getState().report).toEqual(ready);
  });
  it('knows an LTX card by its facts, or by its id when the report leaves it out', () => {
    const report: ReadinessReport = { ready: true, api_reachable: true, default_model: 'minimax/h3', engines: [{ model: 'odd/card', family: 'ltx-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }] };
    expect(isLtxCard('odd/card', report)).toBe(true);
    expect(isLtxCard('Lightricks/LTX-2.5-dev-comfy-int8', report)).toBe(true);
    expect(isLtxCard('Comfy-Org/MiniMax-H3-Ref2VA-comfy-int8', report)).toBe(false);
    expect(isLtxCard(null, report)).toBe(false);
    expect(isLtxCard(null, null)).toBe(false);
  });
});

describe('takeFamily', () => {
  const report = { ready: true, api_reachable: true, default_model: 'lightricks/ltx' } as ReadinessReport;
  it('reads a recorded card, and never today\'s default for a take that recorded none', () => {
    expect(takeFamily({ prompt: 'x', model: 'lightricks/ltx' }, report)).toBe('ltx');
    expect(takeFamily({ prompt: 'x', model: 'minimax/h3' }, report)).toBe('h3');
    expect(takeFamily({ prompt: 'x' }, report)).toBeNull();
    expect(takeFamily({ prompt: 'x', pipeline: 'distilled_two_stage' }, report)).toBe('ltx');
    expect(takeFamily({ prompt: 'x', lora: 'fastest' }, report)).toBe('h3');
    // Steps are written by LTX's controls too, so they say nothing.
    expect(takeFamily({ prompt: 'x', steps: 30 }, report)).toBeNull();
    expect(takeFamily(null, report)).toBeNull();
  });
});
