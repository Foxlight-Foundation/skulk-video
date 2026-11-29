import { describe, expect, it } from 'vitest';
import type { AssetRecord } from '../api';
import { clipFactsWord } from './clipFacts';

const clip: AssetRecord = { sha256: 'c'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1, width: 512, height: 512, fps: 24, frame_count: 121, seconds: 5.042 };

describe('clip facts', () => {
  it('says a clip in one line, and nothing for what the library could not read', () => {
    expect(clipFactsWord(clip)).toBe('512×512 · 24 fps · 121 frames · 5.0 s');
    expect(clipFactsWord({ ...clip, fps: 23.976 })).toBe('512×512 · 23.976 fps · 121 frames · 5.0 s');
    expect(clipFactsWord({ ...clip, width: null, height: null, fps: null, frame_count: null, seconds: null })).toBeUndefined();
    expect(clipFactsWord({ ...clip, kind: 'image' })).toBeUndefined();
    expect(clipFactsWord(undefined)).toBeUndefined();
  });
});
