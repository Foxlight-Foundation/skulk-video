import type { ComposerState, DraftReference, Mode } from './composer.types';

/** The shot document as history keeps it: what compose and the graph edit. */
export interface ShotSnapshot {
  prompt: string;
  mode: Mode;
  seconds: number | null;
  aspect: string | null;
  size: string | null;
  steps: number | null;
  seed: number | null;
  seedLocked: boolean;
  lora: string | null;
  loraStrength: number | null;
  sampler: string | null;
  scheduler: string | null;
  videoShift: number | null;
  audioShift: number | null;
  referenceFidelity: ComposerState['referenceFidelity'];
  followKind: ComposerState['followKind'];
  followStrength: number | null;
  followStart: number | null;
  followEnd: number | null;
  quality: ComposerState['quality'];
  canvas: ComposerState['canvas'];
  model: string | null;
  workflow: ComposerState['workflow'];
  audio: boolean;
  takes: number;
  references: DraftReference[];
}

export type SnapshotKey = keyof ShotSnapshot;

export interface HistoryState {
  /** Documents before the present one, oldest first. */
  past: ShotSnapshot[];
  /** Documents undone from the present, nearest first. */
  future: ShotSnapshot[];
  /** Unix milliseconds the last recorded step began, for coalescing a gesture. */
  recordedAt: number;
  /** Unix milliseconds the last recorded step was last extended, for coalescing typing. */
  touchedAt: number;
  /** The fields the last recorded edit changed, for coalescing typing. */
  recordedKeys: SnapshotKey[];
  canUndo: () => boolean;
  canRedo: () => boolean;
  undo: () => void;
  redo: () => void;
  /** Records the composer's present document as the point after an edit; the store calls this itself. */
  record: (present: ShotSnapshot, now: number) => void;
  /** Forgets everything; the present document becomes the beginning. */
  clear: () => void;
}

/** What the history reads from and writes back to the composer. */
export type Document = Pick<ComposerState, SnapshotKey>;
