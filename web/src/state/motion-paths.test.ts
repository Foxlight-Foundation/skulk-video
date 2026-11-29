import { beforeEach, describe, expect, it } from 'vitest';
import { motionPathFile, useMotionPathsStore } from './motion-paths';
import { useComposerStore } from './composer';

describe('local Motion path drafts', () => {
  beforeEach(() => { useMotionPathsStore.getState().reset(); });
  it('expands endpoints to a complete normalized timeline', async () => {
    const file = motionPathFile([{ start: { x: 0.25, y: 0.5 }, end: { x: 0.75, y: 1 } }], 9);
    expect(file.type).toBe('application/json');
    const text = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => { if (typeof reader.result === 'string') resolve(reader.result); else reject(new Error('The path file was not text.')); }; reader.onerror = reject; reader.readAsText(file); });
    const data: unknown = JSON.parse(text);
    expect(data).toEqual({ version: 1, frame_count: 9, tracks: [[0, 1, 2, 3, 4, 5, 6, 7, 8].map((index) => ({ x: 0.25 + index / 16, y: 0.5 + index / 16 }))] });
  });
  it('keeps up to 16 paths locally and clears them on a new shot or model choice', () => {
    const store = useMotionPathsStore.getState();
    for (let index = 0; index < 20; index += 1) store.add();
    expect(useMotionPathsStore.getState().paths).toHaveLength(16);
    useComposerStore.getState().reset('ltx-motion');
    expect(useMotionPathsStore.getState().paths).toEqual([]);
    store.add();
    useComposerStore.getState().setModel('another-card');
    expect(useMotionPathsStore.getState().paths).toEqual([]);
  });
  it('refuses malformed timelines and positions before allocating media', () => {
    const path = { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } };
    for (const frames of [0, 10, 2882, 1e9, NaN]) expect(() => motionPathFile([path], frames)).toThrow();
    expect(() => motionPathFile([], 9)).toThrow();
    expect(() => motionPathFile(Array.from({ length: 17 }, () => path), 9)).toThrow();
    expect(() => motionPathFile([{ ...path, end: { x: NaN, y: 0 } }], 9)).toThrow();
  });
});
