import type { ReadinessReport, RenderPlan } from '../api';
import type { FleetHost } from '../components/FleetPopover';
import type { FleetState } from '../components/FleetStatus';
import type { FleetWord } from '../state';

/** The name the license requires in every projection. */
export const MODEL_DISPLAY_NAME = 'MiniMax H3';
export const MODEL_ABBR = 'H3';

/** The fleet's word as the status pill's state. */
export const fleetState = (word: FleetWord): FleetState => {
  switch (word) {
    case 'rendering':
      return 'rendering';
    case 'ready':
      return 'ready';
    case 'not-ready':
      return 'not-ready';
    case 'unreachable':
      return 'offline';
    case 'checking':
      return 'checking';
  }
};

/**
 * The host holding the default card, for the model chip's meta: the child
 * names it (from the whole placement set); an older report is searched by
 * the lanes' bounded placed lists.
 */
export const defaultHost = (report: ReadinessReport | null): string | null => {
  if (report?.default_host !== undefined) {
    // The child names the host from the whole placement set; null means no
    // ready host, whatever the lanes' bounded placed lists show.
    return report.default_host;
  }
  const model = report?.default_model;
  if (model === undefined || model === null) {
    return null;
  }
  return report?.lanes?.find((lane) => lane.placed_models?.includes(model))?.node ?? null;
};

/** The selected shot's host; only the default card uses the default-host fact. */
export const selectedHost = (report: ReadinessReport | null, model: string | null, plan: RenderPlan | null): string | null => {
  const id = model ?? report?.default_model;
  // A plan for this card knows: no host means none is ready, though a lane
  // may list a placement that is still loading.
  if (plan !== null && plan.model === id) return plan.render_host ?? null;
  if (id === report?.default_model) return defaultHost(report);
  return report?.lanes?.find((lane) => id != null && lane.placed_models?.includes(id))?.node ?? null;
};

/** Whether a card id names a MiniMax H3 variant. */
export const isH3 = (id: string): boolean => /\bh3\b/i.test(id.replace(/[-_/]/g, ' '));

/**
 * What a card adds beside its family, in plain words, or null when it adds
 * nothing to tell it apart. LTX cards each carry one advanced workflow
 * (inpainting, motion paths, Union guides, DFR detailing) or a transformer
 * (dev); H3 cards differ by the inputs they take and their text encoders.
 */
export const cardVariant = (id: string, report?: ReadinessReport | null): string | null => {
  const engine = report?.engines?.find((candidate) => candidate.model === id);
  const pipelines: readonly string[] = engine?.pipelines ?? [];
  if (engine?.family === 'ltx-2.5' || /ltx-?2\.5/i.test(id)) {
    // The readiness report bounds how many cards it describes in full, so a
    // card's id is the fallback for what it adds.
    if (/mlx/i.test(id)) return 'Apple';
    if (pipelines.includes('inpaint') || engine?.inpainting === true || /-inpaint-/i.test(id)) return 'Inpaint and expand';
    if (pipelines.includes('motion_tracks') || engine?.motion_tracks === true || /-motion-/i.test(id)) return 'Motion paths';
    if (engine?.union_control === true || /-union-/i.test(id)) return 'Union guides';
    if (pipelines.includes('dfr') || /-dfr-/i.test(id)) return 'Detailing';
    if (engine?.transformer_variant === 'dev' || /-dev-/i.test(id)) return pipelines.includes('hq_two_stage') || engine === undefined ? 'Dev and high quality' : 'Dev';
    return 'Distilled';
  }
  if (isH3(id) && engine?.display_name != null) {
    const inputs = /ref2va/i.test(id) ? 'References' : /fl2va/i.test(id) ? 'Text and frames' : null;
    const encoders = /encoders?-int8/i.test(id) ? 'smaller encoders' : null;
    const parts = [inputs, encoders].filter((part): part is string => part !== null);
    return parts.length === 0 ? null : parts.join(', ');
  }
  return null;
};

/** The card the draft renders on: its own choice, else the fleet default. */
export const draftEngine = (model: string | null, report?: ReadinessReport | null) =>
  report?.engines?.find((engine) => engine.model === (model ?? report.default_model));

/**
 * Where a card stands, as the readiness report last saw it: the default
 * card's host is named only once a ready instance holds it; any other card
 * is known only to be placed, which includes one still loading.
 */
export const cardHost = (id: string, report?: ReadinessReport | null): { node: string; ready: boolean } | null => {
  if (id === report?.default_model && report.default_host != null) {
    return { node: report.default_host, ready: true };
  }
  const node = report?.lanes?.find((lane) => lane.placed_models?.includes(id))?.node;
  return node === undefined ? null : { node, ready: false };
};

/**
 * Where a card stands when no ready host holds it: `loading on kite6` while a
 * placement is still coming up, `not placed` when none exists. The report
 * names a ready host only from ready instances, so a placement it lists
 * without one is still loading.
 */
export const unreadyWord = (id: string | null, report?: ReadinessReport | null): string => {
  const node = id === null ? undefined : report?.lanes?.find((lane) => lane.placed_models?.includes(id))?.node;
  return node === undefined ? 'not placed' : `loading on ${node}`;
};

/**
 * A card id as the operator reads it: an H3 card is MiniMax H3 with its
 * variant (`minimax/h3-int8` reads `MiniMax H3 int8`); other cards keep
 * their id.
 */
export const modelWord = (id: string, report?: ReadinessReport | null): string => {
  const declared = report?.engines?.find((engine) => engine.model === id)?.display_name;
  const adds = cardVariant(id, report);
  // Several cards share one family name (seven read "LTX-2.5"), so what each
  // one adds is part of its name wherever a person chooses or reads it.
  const family = declared ?? (/ltx-?2\.5/i.test(id) ? 'LTX-2.5' : null);
  if (family !== null) return adds === null ? family : `${family} · ${adds}`;
  if (!isH3(id)) {
    return id;
  }
  // The mode a card is built for tells two cards of one precision apart.
  const mode = /(fl2va|ref2va|t2va)/i.exec(id)?.[1];
  const variant = /(int8|int4|bf16|fp8|fp16|nvfp4)$/i.exec(id)?.[1];
  return [MODEL_DISPLAY_NAME, mode === undefined ? null : mode.toUpperCase().replace('REF', 'Ref'), variant?.toLowerCase() ?? null].filter((part) => part !== null).join(' ');
};

/**
 * The hosts the readiness report lists, as the popover shows them. Readiness
 * knows one job: when the fleet is busy, the host holding the default card
 * is the one rendering.
 */
export const fleetHosts = (report: ReadinessReport | null, unreachable = false): FleetHost[] => {
  const busyHost = report?.busy === true ? defaultHost(report) : null;
  return (report?.lanes ?? []).map((lane) => {
    const placed = lane.placed_models ?? [];
    return {
      name: lane.node,
      backend: lane.backends.join(', '),
      ...(placed.length === 0 ? {} : { resident: placed.map((model) => modelWord(model, report)).join(', ') }),
      ...(lane.node === busyHost ? { job: 'rendering' } : {}),
      // A retained report while the studio is unreachable: nothing here is known to be up.
      ...(unreachable ? { offline: true } : {}),
    };
  });
};

/** The one idle host to name in the pill, when the fleet has exactly one lane. */
export const soleHost = (report: ReadinessReport | null): string | undefined => {
  const lanes = report?.lanes ?? [];
  return lanes.length === 1 ? lanes[0]?.node : undefined;
};

/** The fleet card's summary line: `kite6 · minimax/h3 resident · kite5 idle`. */
export const fleetSummary = (report: ReadinessReport | null): string => {
  const lanes = report?.lanes ?? [];
  if (lanes.length === 0) {
    return report?.reasons?.[0] ?? 'no host advertises a video engine';
  }
  return lanes.map((lane) => `${lane.node} · ${(lane.placed_models ?? []).length > 0 ? `${(lane.placed_models ?? []).map((model) => modelWord(model, report)).join(', ')} resident` : 'idle'}`).join(' · ');
};
