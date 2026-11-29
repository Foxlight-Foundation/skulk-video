import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { RenderPlan, RenderRequest, RenderResult, Status, StudioClient } from '../api';
import { cancelRemaining, rerunNewSeed, rerunSameSeed, rerunSweep, startSweep } from './launch';
import { LTX_ARRIVED_AT } from './readiness';
import { useRenderStore } from './operations';
import { useSessionStore } from './session';
import { useEstimatesStore } from './estimates';

const plan: RenderPlan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6' };

const row = (id: string, input?: RenderRequest, state: Status<RenderRequest, RenderResult>['state'] = 'succeeded', submission: Status<RenderRequest, RenderResult>['submission'] = 'accepted'): Status<RenderRequest, RenderResult> => ({
  operation_id: id,
  state,
  submission,
  submitted_at: 1,
  updated_at: 1,
  stale: false,
  input_digest: 'd',
  ...(input === undefined ? {} : { input }),
});

describe('launch', () => {
  const client = { plan: vi.fn(), render: { start: vi.fn(), cancel: vi.fn() }, readiness: vi.fn().mockResolvedValue({ ready: true, api_reachable: true }) };
  beforeEach(() => {
    useRenderStore.setState({ rows: [] });
    useSessionStore.setState({ freshRenderId: null, draftTakes: [] });
    client.plan.mockReset();
    client.render.start.mockReset();
    client.render.cancel.mockReset();
    client.render.start.mockImplementation((input: RenderRequest, id: string) => Promise.resolve(row(id, input, 'queued', 'pending')));
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('starts a sweep with consecutive seeds, one batch, the reviewed plan first and fresh plans after', async () => {
    client.plan.mockImplementation((input: RenderRequest) => Promise.resolve({ ...plan, seed: input.seed ?? null, plan_digest: String(input.seed ?? 0).padEnd(64, 'x') }));
    const outcome = await startSweep({ prompt: 'x', audio: true, references: [] }, 7, 3, plan);
    expect(outcome.error).toBeNull();
    expect(outcome.started).toHaveLength(3);
    expect(client.plan).toHaveBeenCalledTimes(2);
    const inputs = client.render.start.mock.calls.map((call) => call[0] as RenderRequest);
    expect(inputs.map((input) => input.seed)).toEqual([7, 8, 9]);
    expect(new Set(inputs.map((input) => input.batch)).size).toBe(1);
    expect(inputs[0]?.plan_digest).toBe(plan.plan_digest);
    // Every take records the card its plan chose.
    expect(inputs.map((input) => input.model)).toEqual([plan.model, plan.model, plan.model]);
    expect(useSessionStore.getState().freshRenderId).toBe(outcome.started[0] ?? null);
    // A start from an idle page brings the poller back.
    expect(useRenderStore.getState().polling).toBe(true);
    useRenderStore.getState().stopPolling();
  });

  it('stops a sweep when a later plan changes shape or has no host', async () => {
    client.plan.mockResolvedValueOnce({ ...plan, steps: 8 });
    let outcome = await startSweep({ prompt: 'x' }, 1, 2, plan);
    expect(outcome.started).toHaveLength(1);
    expect(outcome.error).toBe('the plan changed since it was reviewed; Plan again');
    // What did start is still the fresh render.
    expect(useSessionStore.getState().freshRenderId).toBe(outcome.started[0] ?? null);
    client.render.start.mockClear();
    client.plan.mockResolvedValueOnce({ ...plan, render_host: null });
    outcome = await startSweep({ prompt: 'x' }, 1, 2, plan);
    expect(outcome.error).toBe('the model is not placed on any node');
  });

  it('reruns a take with its own seed on a fresh plan of its request, and with a new seed after a fresh plan', async () => {
    let outcome = await rerunSameSeed(row('a', { prompt: 'x' }));
    expect(outcome.error).toContain('no recorded seed');
    // A digest from before an upgrade, or before the model moved, is not
    // reused: the recorded request is planned again with its seed.
    client.plan.mockResolvedValueOnce({ ...plan, plan_digest: 'n'.repeat(64) });
    outcome = await rerunSameSeed(row('a', { prompt: 'x', seed: 3, plan_digest: 'p'.repeat(64), batch: 'b' }));
    expect(outcome.started).toHaveLength(1);
    const again = client.render.start.mock.calls[0]?.[0] as RenderRequest;
    expect(again.seed).toBe(3);
    expect(again.batch).toBeUndefined();
    expect(again.plan_digest).toBe('n'.repeat(64));
    // The card the plan chose rides with the take.
    expect(again.model).toBe(plan.model);
    client.plan.mockResolvedValue({ ...plan, seed: 99 });
    outcome = await rerunNewSeed(row('a', { prompt: 'x', seed: 3, plan_digest: 'p'.repeat(64) }));
    expect(outcome.error).toBeNull();
    expect((client.render.start.mock.calls[1]?.[0] as RenderRequest).seed).toBe(99);
    expect(await rerunNewSeed(row('a'))).toEqual({ started: [], error: 'the take has no recorded request' });
  });

  it('reruns a uniform sweep and refuses a mixed one', async () => {
    client.plan.mockImplementation((input: RenderRequest) => Promise.resolve({ ...plan, seed: input.seed ?? null }));
    const members = [row('a', { prompt: 'x', seed: 1, batch: 'b' }), row('b', { prompt: 'x', seed: 2, batch: 'b' })];
    const outcome = await rerunSweep(members);
    expect(outcome.started).toHaveLength(2);
    expect(await rerunSweep([members[0] as Status<RenderRequest, RenderResult>, row('c', { prompt: 'y', seed: 3, batch: 'b' })])).toMatchObject({ error: 'members differ beyond their seeds; rerun them one by one' });
  });

  it('cancels the members still going and counts the unresolved', async () => {
    client.render.cancel.mockImplementation((id: string) => Promise.resolve(row(id, undefined, 'cancelled')));
    const outcome = await cancelRemaining([
      row('q', undefined, 'queued'),
      row('r', undefined, 'running'),
      row('i', undefined, 'interrupted', 'accepted'),
      row('u', undefined, 'interrupted', 'uncertain'),
      row('s'),
    ]);
    expect(outcome).toEqual({ cancelled: 3, unresolved: 1 });
    expect(client.render.cancel).toHaveBeenCalledTimes(3);
  });

  it('adds a launch to the open draft only when it is the draft\'s own', async () => {
    client.plan.mockImplementation((input: RenderRequest) => Promise.resolve({ ...plan, seed: input.seed ?? null }));
    // The draft's Render joins the draft.
    const own = await startSweep({ prompt: 'x', audio: true, references: [] }, 7, 1, plan, () => true);
    expect(useSessionStore.getState().draftTakes).toEqual(own.started);
    // A rerun of another shot's sweep from the Renders tab does not.
    const other = [row('o1', { prompt: 'a wolf', seed: 1, audio: true, references: [] }), row('o2', { prompt: 'a wolf', seed: 2, audio: true, references: [] })];
    await rerunSweep(other);
    expect(useSessionStore.getState().draftTakes).toEqual(own.started);
    // A rerun of one of the draft's own takes does.
    const mine = row(own.started[0] ?? '', { prompt: 'x', seed: 7, audio: true, references: [], plan_digest: plan.plan_digest });
    const again = await rerunSameSeed(mine);
    expect(useSessionStore.getState().draftTakes).toEqual([...own.started, ...again.started]);
    // A launch that settles after New render stays out of the new draft.
    let release: (value: unknown) => void = () => undefined;
    client.render.start.mockImplementationOnce((input: RenderRequest, id: string) => new Promise((resolve) => { release = () => { resolve(row(id, input, 'queued', 'pending')); }; }));
    const late = startSweep({ prompt: 'x', audio: true, references: [] }, 9, 1, plan, () => true);
    useSessionStore.getState().newDraft();
    release(undefined);
    await late;
    expect(useSessionStore.getState().draftTakes).toEqual([]);
    // Nor does one that settles after another take is opened in compose.
    client.render.start.mockImplementationOnce((input: RenderRequest, id: string) => new Promise((resolve) => { release = () => { resolve(row(id, input, 'queued', 'pending')); }; }));
    const loading = startSweep({ prompt: 'x', audio: true, references: [] }, 11, 1, plan, () => true);
    useSessionStore.getState().setDraftTakes(['opened']);
    release(undefined);
    await loading;
    expect(useSessionStore.getState().draftTakes).toEqual(['opened']);
  });

  it('does not move a take that recorded no card onto a default of another family', async () => {
    const ltx = { ...plan, model: 'Lightricks/LTX-2.5-distilled-comfy-int8' };
    client.plan.mockResolvedValue(ltx);
    const refused = 'this take did not record its card, and the default card is now a different model; open it in compose and choose its card';
    expect(await rerunSameSeed(row('old', { prompt: 'x', seed: 7 }))).toEqual({ started: [], error: refused });
    expect(await rerunNewSeed(row('old', { prompt: 'x', seed: 7 }))).toEqual({ started: [], error: refused });
    expect(client.render.start).not.toHaveBeenCalled();
    // An LTX take of its day still runs on an LTX default, and an H3 one on H3.
    expect((await rerunSameSeed(row('ltx', { prompt: 'x', seed: 7, pipeline: 'distilled_two_stage' }))).error).toBeNull();
    client.plan.mockResolvedValue(plan);
    expect((await rerunSameSeed(row('h3', { prompt: 'x', seed: 7 }))).error).toBeNull();
    // A plain take from after LTX arrived could have run on either family.
    const later = { ...row('later', { prompt: 'x', seed: 7 }), submitted_at: LTX_ARRIVED_AT + 60 };
    expect(await rerunSameSeed(later)).toEqual({ started: [], error: 'this take did not record its card; open it in compose and choose its card' });
  });

  it('gives a same-seed rerun the estimate of the take it repeats', async () => {
    useEstimatesStore.setState({ estimates: { old: { seconds: 300 } } });
    client.plan.mockResolvedValueOnce({ ...plan, estimated_seconds: null });
    const again = await rerunSameSeed(row('old', { prompt: 'x', seed: 7, audio: true, references: [], plan_digest: plan.plan_digest }));
    expect(useEstimatesStore.getState().estimates[again.started[0] ?? '']).toEqual({ seconds: 300 });
  });
});
