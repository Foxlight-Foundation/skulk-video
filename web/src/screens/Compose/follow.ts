import type { AssetRecord, ReadinessReport, RenderPlan } from '../../api';
import type { FollowClip, FollowEditorProps, FollowKind } from '../../components/FollowEditor';
import { isLtxCard, shotMode, type ComposerState } from '../../state';

/** The composer fields the follow editor reads and the actions it drives. */
export type FollowShot = Pick<
  ComposerState,
  'model' | 'mode' | 'references' | 'followKind' | 'followStrength' | 'followStart' | 'followEnd' | 'addReference' | 'removeReference' | 'setFollow'
>;

/** The shot fields that decide what the follow control reads and whether it is offered. */
export type FollowReading = Pick<ComposerState, 'model' | 'mode' | 'references' | 'followKind'>;

/** The guides the card derives for the shot's mode, and the one a clip gives by default. */
const offeredKinds = (shot: FollowReading, report: ReadinessReport | null, plan: RenderPlan | null): { kinds: FollowKind[]; defaultKind: FollowKind | null } => {
  const card = plan?.model ?? shot.model ?? report?.default_model ?? null;
  const engine = (report?.engines ?? []).find((candidate) => candidate.model === card);
  const mode = shotMode(shot.mode, shot.references, plan);
  const kinds = (engine?.guides ?? []).filter((guide) => (guide.modes ?? []).length === 0 || (guide.modes ?? []).includes(mode)).map((guide) => guide.kind).filter(isKind);
  const declared = engine?.default_guide ?? null;
  // The default is the card's when it derives it for this mode, else the
  // first guide it does: the same kind the planner resolves when the shot
  // names none.
  return { kinds, defaultKind: declared !== null && isKind(declared) && kinds.includes(declared) ? declared : (kinds[0] ?? null) };
};

/** Whether the follow control belongs on screen: the card derives a guide, or the shot follows a clip to let go of. */
export const followOffered = (shot: FollowReading, report: ReadinessReport | null, plan: RenderPlan | null): boolean => {
  const card = plan?.model ?? shot.model ?? report?.default_model ?? null;
  // Union owns the control role for LTX; H3's ControlNet editor would send a
  // different contract and mislabel a prepared map as an inferred pose guide.
  if (isLtxCard(card, report)) return false;
  return offeredKinds(shot, report, plan).kinds.length > 0 || shot.references.some((reference) => reference.role === 'control');
};

/** What the shot follows, as the slate and the graph read it: `off`, `pose · dancer.mp4`. */
export const followWord = (shot: FollowReading, report: ReadinessReport | null, plan: RenderPlan | null): string => {
  const followed = shot.references.find((reference) => reference.role === 'control');
  if (followed === undefined) {
    return 'off';
  }
  const { kinds, defaultKind } = offeredKinds(shot, report, plan);
  return `${plan?.control_kind ?? shot.followKind ?? defaultKind ?? kinds[0] ?? 'pose'} · ${followed.label}`;
};

/** What a screen needs to show and edit what the shot follows. */
export interface FollowModel {
  /** Whether the card derives any guide on its host; without one there is nothing to offer. */
  offered: boolean;
  /** The slate's reading: `off`, `pose · dancer.mp4`. */
  word: string;
  /** The editor's props, or null when the card's engine facts are not known. */
  editor: FollowEditorProps | null;
}

const isKind = (value: string): value is FollowKind => value === 'pose' || value === 'depth' || value === 'edges';

const asClip = (asset: AssetRecord): FollowClip | null =>
  asset.kind === 'video' || asset.kind === 'image' ? { sha256: asset.sha256, label: asset.label ?? asset.sha256.slice(0, 10), kind: asset.kind } : null;

/**
 * The follow editor for the card the shot renders on: its published guides
 * for the shot's mode and the ControlNet's defaults, the clip the shot
 * follows, and the library's clips and pictures it could follow instead.
 */
export const followModel = (shot: FollowShot, report: ReadinessReport | null, assets: readonly AssetRecord[], plan: RenderPlan | null): FollowModel => {
  const card = plan?.model ?? shot.model ?? report?.default_model ?? null;
  const engine = (report?.engines ?? []).find((candidate) => candidate.model === card);
  const { kinds, defaultKind } = offeredKinds(shot, report, plan);
  const index = shot.references.findIndex((reference) => reference.role === 'control');
  const followed = shot.references[index];
  const clip: FollowClip | null =
    followed === undefined ? null : { sha256: followed.sha256, label: followed.label, kind: followed.kind === 'image' ? 'image' : 'video' };
  const word = followWord(shot, report, plan);
  if (engine?.family === 'ltx-2.5') return { offered: false, word: 'off', editor: null };
  if (engine === undefined) {
    return { offered: false, word, editor: null };
  }
  const bounds = engine.control_strength_bounds ?? [0, 10];
  const window = engine.default_control_window ?? [0, 1];
  return {
    offered: followOffered(shot, report, plan),
    word,
    editor: {
      clip,
      choices: assets.map(asClip).filter((choice): choice is FollowClip => choice !== null),
      onClip: (sha256) => {
        const asset = assets.find((candidate) => candidate.sha256 === sha256);
        const chosen = asset === undefined ? null : asClip(asset);
        if (chosen !== null) {
          shot.addReference({ role: 'control', sha256, label: chosen.label, kind: chosen.kind });
        }
      },
      onRemove: () => {
        if (index >= 0) {
          shot.removeReference(index);
        }
      },
      kinds,
      kind: shot.followKind,
      defaultKind,
      onKind: (next) => {
        shot.setFollow({ followKind: next });
      },
      strength: shot.followStrength,
      defaultStrength: engine.default_control_strength ?? null,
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

/** The plan's follow window and strength, as the plan card and graph read them: `× 0.8 · 0 → 0.5`. */
export const followMeta = (plan: RenderPlan): string => {
  const strength = plan.control_strength === undefined || plan.control_strength === null ? 'card strength' : `× ${String(plan.control_strength)}`;
  return `${strength} · ${String(plan.control_start ?? 0)} → ${String(plan.control_end ?? 1)}`;
};
