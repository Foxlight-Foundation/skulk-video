import { create } from 'zustand';
import type { MotionPath, MotionPathsState } from './motion-paths.types';

const draft = (): MotionPath => ({ start: { x: 0.25, y: 0.5 }, end: { x: 0.75, y: 0.5 } });
/** Bounded, browser-local path drafts, separate from the durable shot and media. */
export const useMotionPathsStore = create<MotionPathsState>()((set, get) => ({
  paths: [], draft: draft(),
  setDraft: (path) => { if ([path.start.x, path.start.y, path.end.x, path.end.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) set({ draft: path }); },
  add: () => { const state = get(); if (state.paths.length < 16) set({ paths: [...state.paths, state.draft] }); },
  remove: (index) => { set({ paths: get().paths.filter((_, at) => at !== index) }); },
  reset: () => { set({ paths: [], draft: draft() }); },
}));

/** Expand each endpoint pair into complete, bounded version-one path media. */
export const motionPathFile = (paths: readonly MotionPath[], frames: number): File => {
  if (!Number.isInteger(frames) || frames < 9 || frames > 2881 || (frames - 1) % 8 !== 0 || paths.length < 1 || paths.length > 16) throw new Error('Choose up to 16 paths and a complete 8n+1 timeline.');
  const tracks = paths.map((path) => {
    if (![path.start.x, path.start.y, path.end.x, path.end.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) throw new Error('Path endpoints must lie inside the canvas.');
    return Array.from({ length: frames }, (_, frame) => {
      const position = frame / (frames - 1);
      return { x: Number((path.start.x + (path.end.x - path.start.x) * position).toFixed(6)), y: Number((path.start.y + (path.end.y - path.start.y) * position).toFixed(6)) };
    });
  });
  const file = new File([JSON.stringify({ version: 1, frame_count: frames, tracks })], 'motion-paths.json', { type: 'application/json' });
  if (file.size > 4 * 1024 * 1024) throw new Error('The path file exceeds 4 MiB.');
  return file;
};
