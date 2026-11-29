import type { ReadinessReport, RenderPlan, RenderRequest } from '../../api';
import type { RegionEditorProps } from '../../components/RegionEditor';
import { derivedMode, type ComposerState } from '../../state';

/** The composer fields the region editor reads and the actions it drives. */
export type RegionShot = Pick<ComposerState, 'model' | 'references' | 'followStrength' | 'followStart' | 'followEnd' | 'setFollow' | 'setRegion'>;

/** What a screen needs to show and edit the region a shot regenerates. */
export interface RegionModel {
  /** Whether the shot regenerates a painted region of a take. */
  active: boolean;
  /** The slate's reading: `off`, `painted · take · seed 7`. */
  word: string;
  /** The editor's props, or null when the shot regenerates no region. */
  editor: RegionEditorProps | null;
}

/** What the region reads on the slate and the graph: `off`, or the take it is painted on. */
export const regionWord = (shot: Pick<ComposerState, 'references'>): string => {
  const source = shot.references.find((reference) => reference.role === 'source');
  const mask = shot.references.find((reference) => reference.role === 'mask');
  if (mask === undefined) {
    return 'off';
  }
  return `painted · ${source?.label ?? mask.label}`;
};

/**
 * The region editor for a shot that regenerates part of a take: the painted
 * mask as the library serves it, the take it is cut from, and the
 * ControlNet's strength and window at the card's defaults (shared with a
 * followed clip, since one ControlNet reads both).
 */
export const regionModel = (shot: RegionShot, report: ReadinessReport | null, plan: RenderPlan | null, assetUrl: (sha256: string) => URL): RegionModel => {
  const mask = shot.references.find((reference) => reference.role === 'mask');
  const source = shot.references.find((reference) => reference.role === 'source');
  const word = regionWord(shot);
  if (mask === undefined) {
    return { active: false, word, editor: null };
  }
  const card = plan?.model ?? shot.model ?? report?.default_model ?? null;
  const engine = (report?.engines ?? []).find((candidate) => candidate.model === card);
  if (engine?.family === 'ltx-2.5') {
    // LTX owns its fixed inpaint workflow in LtxControls; H3's ControlNet
    // strength/window must never be attached to the same source and mask.
    return { active: false, word, editor: null };
  }
  const bounds = engine?.control_strength_bounds ?? [0, 10];
  const window = engine?.default_control_window ?? [0, 1];
  return {
    active: true,
    word,
    editor: {
      mask: mask.missing === true ? null : assetUrl(mask.sha256),
      source: source?.label ?? 'the take',
      onStop: () => {
        shot.setRegion(null);
      },
      shared: shot.references.some((reference) => reference.role === 'control'),
      strength: shot.followStrength,
      defaultStrength: engine?.default_control_strength ?? null,
      strengthBounds: [bounds[0], bounds[1]],
      onStrength: (next) => {
        shot.setFollow({ followStrength: next });
      },
      start: shot.followStart,
      end: shot.followEnd,
      defaultWindow: [window[0], window[1]],
      onWindow: (start, end) => {
        shot.setFollow({ followStart: start, followEnd: end });
      },
    },
  };
};

/**
 * Whether a take can have a region regenerated: the host publishes a
 * ControlNet for the take's card and mode, by a guide it derives for that
 * mode or by the ControlNet's default strength. The card and mode are the
 * take's own, read as the compose page reads the shot the take loads into
 * (a mask and its source decide no mode); without a ControlNet the planner
 * would refuse the shot.
 */
export const regionOffered = (report: ReadinessReport | null, take: Pick<RenderRequest, 'model' | 'mode' | 'references'>): boolean => {
  const card = take.model ?? report?.default_model ?? null;
  const engine = (report?.engines ?? []).find((candidate) => candidate.model === card);
  if (engine === undefined) {
    return false;
  }
  const mode = derivedMode(take.mode ?? 'auto', (take.references ?? []).map((reference) => reference.role));
  const derived = (engine.guides ?? []).some((guide) => (guide.modes ?? []).length === 0 || (guide.modes ?? []).includes(mode));
  return (engine.default_control_strength !== undefined && engine.default_control_strength !== null) || derived;
};
