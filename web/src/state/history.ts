import { create } from 'zustand';
import { useComposerStore } from './composer';
import type { ComposerState } from './composer.types';
import type { Document, HistoryState, ShotSnapshot, SnapshotKey } from './history.types';

/** The fields history keeps, the same the draft persists. */
export const SNAPSHOT_KEYS: readonly SnapshotKey[] = [
  'prompt',
  'mode',
  'seconds',
  'aspect',
  'size',
  'steps',
  'seed',
  'seedLocked',
  'lora',
  'loraStrength',
  'sampler',
  'scheduler',
  'videoShift',
  'audioShift',
  'referenceFidelity',
  'followKind',
  'followStrength',
  'followStart',
  'followEnd',
  'quality',
  'canvas',
  'model',
  'workflow',
  'audio',
  'takes',
  'references',
];

/** Keystrokes closer together than this fold into one undo step. */
export const COALESCE_MS = 800;
/** Edits this close together are one gesture (a quality click sets the adapter, the steps and the strength) and one step. */
export const GESTURE_MS = 50;
/** How many steps back an operator can go. */
export const HISTORY_LIMIT = 100;

export const snapshotOf = (document: Document): ShotSnapshot => ({
  prompt: document.prompt,
  mode: document.mode,
  seconds: document.seconds,
  aspect: document.aspect,
  size: document.size,
  steps: document.steps,
  seed: document.seed,
  seedLocked: document.seedLocked,
  lora: document.lora,
  loraStrength: document.loraStrength,
  sampler: document.sampler,
  scheduler: document.scheduler,
  videoShift: document.videoShift,
  audioShift: document.audioShift,
  referenceFidelity: document.referenceFidelity,
  followKind: document.followKind,
  followStrength: document.followStrength,
  followStart: document.followStart,
  followEnd: document.followEnd,
  quality: document.quality,
  canvas: document.canvas,
  model: document.model,
  workflow: document.workflow,
  audio: document.audio,
  takes: document.takes,
  references: document.references,
});

const changedKeys = (before: ShotSnapshot, after: ShotSnapshot): SnapshotKey[] => SNAPSHOT_KEYS.filter((key) => before[key] !== after[key]);

/** The document as history last saw it: the point every next edit is measured from. */
let present: ShotSnapshot = snapshotOf(useComposerStore.getState());
/** Set while history writes the composer, so its own write is not recorded. */
let applying = false;

/** The document fields outside the plan: a step over them alone keeps the plan. */
const OUTSIDE_PLAN: readonly SnapshotKey[] = ['takes', 'seedLocked'];

const apply = (snapshot: ShotSnapshot): void => {
  applying = true;
  try {
    const current = useComposerStore.getState();
    if (changedKeys(snapshotOf(current), snapshot).every((key) => OUTSIDE_PLAN.includes(key))) {
      // The take count and the seed lock do not touch the render request,
      // so stepping over them leaves the reviewed plan and Render as they are.
      useComposerStore.setState({ ...snapshot });
    } else {
      // A step back or forward is an edit: the plan no longer describes the
      // document, and the revision moves so an in-flight review cannot land.
      useComposerStore.setState({ ...snapshot, plan: null, error: null, revision: current.revision + 1 });
    }
  } finally {
    applying = false;
  }
  present = snapshot;
};

/**
 * Undo and redo over the shot document. Every edit the composer records,
 * from compose or the graph, becomes a step; typing coalesces into one step
 * per pause. Stepping back writes the document into the composer and clears
 * its plan, so the graph plans the restored shot again.
 */
export const useHistoryStore = create<HistoryState>()((set, get) => ({
  past: [],
  future: [],
  recordedAt: 0,
  touchedAt: 0,
  recordedKeys: [],
  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
  undo: () => {
    const { past, future } = get();
    const target = past[past.length - 1];
    if (target === undefined) {
      return;
    }
    set({ past: past.slice(0, -1), future: [present, ...future], recordedAt: 0, touchedAt: 0, recordedKeys: [] });
    apply(target);
  },
  redo: () => {
    const { past, future } = get();
    const target = future[0];
    if (target === undefined) {
      return;
    }
    set({ past: [...past, present], future: future.slice(1), recordedAt: 0, touchedAt: 0, recordedKeys: [] });
    apply(target);
  },
  record: (next, now) => {
    const keys = changedKeys(present, next);
    if (keys.length === 0) {
      present = next;
      return;
    }
    const { past, recordedAt, touchedAt, recordedKeys } = get();
    // Typing: another keystroke within the pause since the last one extends
    // the step, however long the typing has gone on; a pause ends it.
    const typing = keys.length === 1 && keys[0] === 'prompt' && recordedKeys.length === 1 && recordedKeys[0] === 'prompt' && now - touchedAt < COALESCE_MS;
    // A gesture is judged from the moment its step began, so a slow chain
    // of writes cannot extend one step indefinitely.
    const gesture = recordedKeys.length > 0 && now - recordedAt < GESTURE_MS;
    const coalesce = typing || gesture;
    // A coalesced step's keys accumulate so the next edit is judged against all.
    set({ past: coalesce ? past : [...past, present].slice(-HISTORY_LIMIT), future: [], recordedAt: coalesce ? recordedAt : now, touchedAt: now, recordedKeys: coalesce ? [...new Set([...recordedKeys, ...keys])] : keys });
    present = next;
  },
  clear: () => {
    present = snapshotOf(useComposerStore.getState());
    set({ past: [], future: [], recordedAt: 0, touchedAt: 0, recordedKeys: [] });
  },
}));

useComposerStore.subscribe((state: ComposerState, previous: ComposerState) => {
  if (applying) {
    return;
  }
  // The take count and the seed lock are the document fields outside the
  // plan, and so outside the revision; a change to either is an edit all
  // the same, so stepping back past another edit does not carry it away.
  if (state.revision === previous.revision && state.takes === previous.takes && state.seedLocked === previous.seedLocked) {
    // Not an edit: a plan landing, a draft restored from storage, a seed
    // lock. The document is what it is; nothing to step back to.
    present = snapshotOf(state);
    return;
  }
  useHistoryStore.getState().record(snapshotOf(state), Date.now());
});
