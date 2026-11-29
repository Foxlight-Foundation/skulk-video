import { create } from 'zustand';
import { getClient } from '../api/instance';
import type { ReadinessReport, RenderRequest } from '../api';
import type { FleetWord, ReadinessState } from './readiness.types';

/** Fleet readiness as the child observes it; refreshed on a cadence and after every start or cancel. */
export const useReadinessStore = create<ReadinessState>()((set, get) => {
  // Refreshes overlap (boot, the cadence, an active-set change); only the
  // latest one may write, so an older failure never undoes a newer answer.
  let ticket = 0;
  return {
    report: null,
    requestedModel: null,
    unreachable: false,
    checking: false,
    checkedAt: null,
    refresh: async (model) => {
      const mine = ++ticket;
      const requestedModel = model === undefined ? get().requestedModel : model;
      set({ checking: true, requestedModel });
      try {
        const report = await getClient().readiness(requestedModel);
        if (mine === ticket) {
          set({ report, unreachable: false, checking: false, checkedAt: Date.now() });
        }
      } catch {
        // The child is gone, not the fleet: readiness stays as last seen and
        // the pill says the studio is unreachable.
        if (mine === ticket) {
          set({ unreachable: true, checking: false });
        }
      }
    },
  };
});

/**
 * Whether a card is an LTX-2.5 card. The report describes a bounded number
 * of cards in full, and a newly chosen card's facts arrive only with the
 * next refresh (or never, if it fails), so a card it leaves out is known by
 * its id: one naming LTX and not H3.
 */
export const isLtxCard = (id: string | null, report: ReadinessReport | null): boolean => {
  const card = id ?? report?.default_model ?? null;
  if (card === null) return false;
  const engine = report?.engines?.find((candidate) => candidate.model === card);
  if (engine !== undefined) return engine.family === 'ltx-2.5';
  return /ltx/i.test(card) && !/\bh3\b/i.test(card.replace(/[-_/]/g, ' '));
};

/**
 * When the Studio could first render LTX-2.5 (the LTX workflows' merge, in
 * epoch seconds). Every take submitted before it ran on MiniMax H3.
 */
export const LTX_ARRIVED_AT = 1792391511;

/**
 * The family a take ran on, from what it recorded: its card, its own
 * inputs, or its age when it predates LTX. Null when none of them says, a
 * take that could have run on either family.
 */
export const recordedFamily = (input: RenderRequest | null | undefined, submittedAt: number, report: ReadinessReport | null): 'ltx' | 'h3' | null =>
  takeFamily(input, report) ?? (input?.model == null && submittedAt < LTX_ARRIVED_AT ? 'h3' : null);

/**
 * The family a take ran on: its recorded card's, or, for a take recorded
 * before cards were, what its own inputs show. Today's default never stands
 * in for the default of the take's day; null when the inputs show neither.
 */
export const takeFamily = (input: RenderRequest | null | undefined, report: ReadinessReport | null): 'ltx' | 'h3' | null => {
  if (input == null) return null;
  if (input.model != null) return isLtxCard(input.model, report) ? 'ltx' : 'h3';
  if (input.pipeline != null || input.decoder != null || input.editing != null || input.inpainting != null || input.audio_conditioning != null || input.union_control != null || input.motion_tracks != null || input.prompt_relay != null) return 'ltx';
  // Steps are shared: LTX's own controls write them too. Only H3's own
  // settings say H3.
  return input.lora != null || input.lora_strength != null || input.video_shift != null || input.audio_shift != null || input.control_kind != null ? 'h3' : null;
};

/**
 * The fleet's word, as the page decides it: rendering when the fleet or this
 * page has work in flight, ready otherwise, not ready or unreachable when the
 * host says so, checking before the first answer.
 *
 * The word answers for the selected card: the report's readiness and busy
 * facts are the default card's, so another card is ready when a lane holds
 * it and not ready when none does.
 */
export const fleetWord = (report: ReadinessReport | null, unreachable: boolean, activeHere: number, selected: string | null = null): FleetWord => {
  if (unreachable) {
    return 'unreachable';
  }
  if (report === null) {
    return 'checking';
  }
  if (selected !== null && selected !== report.default_model) {
    if (!report.api_reachable) {
      return 'unreachable';
    }
    const placed = (report.lanes ?? []).some((lane) => lane.placed_models?.includes(selected) === true);
    return !placed ? 'not-ready' : activeHere > 0 ? 'rendering' : 'ready';
  }
  if (!report.ready) {
    return report.api_reachable ? 'not-ready' : 'unreachable';
  }
  return report.busy === true || activeHere > 0 ? 'rendering' : 'ready';
};

/** How many hosts the readiness report says can render. */
export const laneCount = (report: ReadinessReport | null): number => report?.lanes?.length ?? 0;
