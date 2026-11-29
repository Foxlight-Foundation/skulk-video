/** A normalized endpoint in the output canvas. */
export interface MotionPoint { readonly x: number; readonly y: number }
/** A straight trajectory, expanded to the entire timeline only when saved. */
export interface MotionPath { readonly start: MotionPoint; readonly end: MotionPoint }
/** Temporary editor state. It is not persisted or sent as a render parameter. */
export interface MotionPathsState {
  paths: readonly MotionPath[];
  draft: MotionPath;
  setDraft: (path: MotionPath) => void;
  add: () => void;
  remove: (index: number) => void;
  reset: () => void;
}
