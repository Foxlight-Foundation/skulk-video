/** What a render derives from a followed clip: the figures' pose, the scene's depth, its edges. */
export type FollowKind = 'pose' | 'depth' | 'edges';

/** A library clip or picture a shot can follow. */
export interface FollowClip {
  sha256: string;
  /** The asset's label or file name. */
  label: string;
  kind: 'image' | 'video';
}

export interface FollowEditorProps {
  /** The clip the shot follows, or null before one is chosen. */
  clip: FollowClip | null;
  /** Library clips and pictures the shot could follow instead, newest first. */
  choices: readonly FollowClip[];
  onClip: (sha256: string) => void;
  onRemove: () => void;
  /** Guides the card derives for the shot's mode; empty when it derives none. */
  kinds: readonly FollowKind[];
  /** The kind the shot sets; null takes `defaultKind`. */
  kind: FollowKind | null;
  /** The card's default guide. */
  defaultKind: FollowKind | null;
  onKind: (kind: FollowKind | null) => void;
  /** The strength the shot sets; null takes `defaultStrength`. */
  strength: number | null;
  /** The card's ControlNet strength. */
  defaultStrength: number | null;
  strengthBounds: readonly [number, number];
  onStrength: (strength: number | null) => void;
  /** Where following starts and stops, as fractions of the schedule; null takes the default. */
  start: number | null;
  end: number | null;
  defaultWindow: readonly [number, number];
  onWindow: (start: number | null, end: number | null) => void;
}
