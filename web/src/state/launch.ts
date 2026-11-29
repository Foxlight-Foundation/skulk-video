import { getClient } from '../api/instance';
import { StudioApiError, type RenderPlan, type RenderRequest, type RenderResult, type Status } from '../api';
import { isLtxCard, recordedFamily, useReadinessStore } from './readiness';
import { useRenderStore } from './operations';
import { useSessionStore } from './session';
import { useEstimatesStore } from './estimates';
import { planShape, randomId, randomSeed, seedAt, sweepBase, uniform } from './sweeps';

/**
 * Decides at launch whether what starts belongs to the open draft, and adds
 * it later only if that draft is still the one open.
 */
const draftJoiner = (ofDraft: (draftTakes: readonly string[]) => boolean) => {
  const session = useSessionStore.getState();
  const version = session.draftVersion;
  const belongs = ofDraft(session.draftTakes);
  return (operationIds: string[]): void => {
    if (belongs && useSessionStore.getState().draftVersion === version) useSessionStore.getState().addDraftTakes(operationIds);
  };
};

const message = (error: unknown): string => (error instanceof StudioApiError || error instanceof Error ? error.message : 'the studio did not answer');

export interface LaunchOutcome {
  /** The operation ids started, in order. */
  started: string[];
  /** Why the launch stopped early, if it did. */
  error: string | null;
}

/**
 * Starts `count` takes of one request with consecutive seeds. Member 0
 * reuses the reviewed plan when given; every later member is planned
 * fresh and refused when the plan shape changed or no host is placed, so a
 * sweep never mixes models, canvases, adapters or hosts.
 *
 * `ofDraft` says, from the draft's own takes, whether this launch belongs to
 * the shot being written: the draft's Render does, a rerun only of one of the
 * draft's own takes. What starts joins the draft only while that same draft
 * is still open, so a rerun from the Renders tab, or a launch that finishes
 * after New render, never lands in another shot's graph. `recordedAt` is
 * the submission time of the recorded take a rerun repeats, whose blank card
 * means the default of its day; a launch from the draft passes null.
 */
export const startSweep = async (base: RenderRequest, baseSeed: number, count: number, reviewed: RenderPlan | null, ofDraft: (draftTakes: readonly string[]) => boolean = () => false, recordedAt: number | null = null): Promise<LaunchOutcome> => {
  const client = getClient();
  const render = useRenderStore.getState();
  const started: string[] = [];
  const batch = count > 1 ? randomId() : null;
  let shape: string | null = reviewed === null ? null : planShape(reviewed);
  const joinDraft = draftJoiner(ofDraft);
  // Whatever stopped the launch, what did start is marked and the fleet re-read.
  const done = (error: string | null): LaunchOutcome => {
    if (started.length > 0) {
      useSessionStore.getState().markFreshRender(started[0] ?? null);
      joinDraft(started);
      void useReadinessStore.getState().refresh();
    }
    return { started, error };
  };
  for (let index = 0; index < count; index += 1) {
    const input: RenderRequest = { ...sweepBase(base), seed: seedAt(baseSeed, index) };
    if (batch !== null) {
      input.batch = batch;
    }
    let estimate: number | null | undefined = reviewed?.estimated_seconds;
    try {
      if (index === 0 && reviewed !== null) {
        input.plan_digest = reviewed.plan_digest;
        // The card the plan chose is recorded with the take, so running it
        // again renders on that card even after the fleet default moves.
        input.model = input.model ?? reviewed.model;
      } else {
        const plan = await client.plan(input);
        if (plan.render_host === undefined || plan.render_host === null) {
          return done('the model is not placed on any node');
        }
        if (shape !== null && planShape(plan) !== shape) {
          return done('the plan changed since it was reviewed; Plan again');
        }
        // A rerun's base is a recorded take, whose blank card is history.
        const refusal = recordedAt === null ? null : unrecordedCardRefusal(base, recordedAt, plan);
        if (refusal !== null) return done(refusal);
        shape = planShape(plan);
        estimate = plan.estimated_seconds;
        input.plan_digest = plan.plan_digest;
        input.model = input.model ?? plan.model;
        input.seed = plan.seed ?? input.seed ?? null;
      }
      const row = await render.start(input, randomId());
      started.push(row.operation_id);
      if (estimate !== undefined && estimate !== null) useEstimatesStore.getState().record(row.operation_id, estimate);
    } catch (error: unknown) {
      return done(message(error));
    }
  }
  return done(null);
};

/**
 * Why a take that recorded no card cannot run again on today's default, or
 * null. Before cards were recorded a take ran on the default of its day. Its
 * family comes from its own inputs, or from its age when it predates LTX; a
 * later take with neither could have run on either family, so it is refused
 * rather than guessed. When the default is now another family, running it
 * again would render a different model, so that is refused too.
 */
export const unrecordedCardRefusal = (recorded: RenderRequest, submittedAt: number, planned: RenderPlan): string | null => {
  if (recorded.model != null) return null;
  const report = useReadinessStore.getState().report;
  const was = recordedFamily(recorded, submittedAt, report);
  if (was === null) return 'this take did not record its card; open it in compose and choose its card';
  const now = isLtxCard(planned.model, report) ? 'ltx' : 'h3';
  return was === now ? null : 'this take did not record its card, and the default card is now a different model; open it in compose and choose its card';
};

/**
 * Runs a take again with the same seed. The recorded request is planned
 * afresh: a take's old digest binds the placement and the release it was
 * reviewed under, so a moved model or an upgrade would refuse it, while the
 * request and its seed are what "the same take" means.
 */
export const rerunSameSeed = async (row: Status<RenderRequest, RenderResult>): Promise<LaunchOutcome> => {
  const input = row.input;
  if (input === undefined || input === null) {
    return { started: [], error: 'the take has no recorded request' };
  }
  if (input.seed === undefined || input.seed === null) {
    return { started: [], error: 'the take has no recorded seed; use Render again' };
  }
  const joinDraft = draftJoiner((draftTakes) => draftTakes.includes(row.operation_id));
  try {
    const again: RenderRequest = { ...input };
    delete again.batch;
    delete again.plan_digest;
    const plan = await getClient().plan(again);
    if (plan.render_host === undefined || plan.render_host === null) {
      return { started: [], error: 'the model is not placed on any node' };
    }
    const refusal = unrecordedCardRefusal(input, row.submitted_at, plan);
    if (refusal !== null) return { started: [], error: refusal };
    again.plan_digest = plan.plan_digest;
    again.model = again.model ?? plan.model;
    const started = await useRenderStore.getState().start(again, randomId());
    // The fresh plan's estimate, else the one of the take it repeats.
    const prior = plan.estimated_seconds ?? useEstimatesStore.getState().estimates[row.operation_id]?.seconds;
    if (prior !== undefined) useEstimatesStore.getState().record(started.operation_id, prior);
    useSessionStore.getState().markFreshRender(started.operation_id);
    joinDraft([started.operation_id]);
    void useReadinessStore.getState().refresh();
    return { started: [started.operation_id], error: null };
  } catch (error: unknown) {
    return { started: [], error: message(error) };
  }
};

/** Runs a take again with a new seed, planned fresh. */
export const rerunNewSeed = async (row: Status<RenderRequest, RenderResult>): Promise<LaunchOutcome> => {
  const input = row.input;
  if (input === undefined || input === null) {
    return { started: [], error: 'the take has no recorded request' };
  }
  return startSweep(input, randomSeed(), 1, null, (draftTakes) => draftTakes.includes(row.operation_id), row.submitted_at);
};

/** Runs a whole sweep again from a new base seed; the members must differ by seed alone. */
export const rerunSweep = async (members: readonly Status<RenderRequest, RenderResult>[]): Promise<LaunchOutcome> => {
  const first = members[0]?.input;
  if (first === undefined || first === null || !uniform(members)) {
    return { started: [], error: 'members differ beyond their seeds; rerun them one by one' };
  }
  return startSweep(first, randomSeed(), members.length, null, (draftTakes) => members.some((member) => draftTakes.includes(member.operation_id)), members[0]?.submitted_at ?? null);
};

/** Cancels every member still going; interrupted rows without an accepted submission are left, and counted. */
export const cancelRemaining = async (members: readonly Status<RenderRequest, RenderResult>[]): Promise<{ cancelled: number; unresolved: number }> => {
  const render = useRenderStore.getState();
  let cancelled = 0;
  let unresolved = 0;
  for (const member of members) {
    if (member.state === 'queued' || member.state === 'running' || (member.state === 'interrupted' && member.submission === 'accepted')) {
      await render.cancel(member.operation_id);
      cancelled += 1;
    } else if (member.state === 'interrupted') {
      unresolved += 1;
    }
  }
  void useReadinessStore.getState().refresh();
  return { cancelled, unresolved };
};
