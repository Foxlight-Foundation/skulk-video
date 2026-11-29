import { describe, expect, it } from 'vitest';
import type { AssetRecord } from '../../api';
import { assetMeta, assetName, shown, sizeWord, tileLabel } from './facts';

const asset = (sha: string, kind: AssetRecord['kind'], label?: string): AssetRecord => ({ sha256: sha.padEnd(64, sha), kind, media_type: 'x', size_bytes: 2202009, added_at: 1, ...(label === undefined ? {} : { label }), width: 1536, height: 1024 });

describe('library facts', () => {
  it('names, sizes and labels assets', () => {
    expect(sizeWord(2202009)).toBe('2.1 MB');
    expect(sizeWord(2000)).toBe('2 KB');
    expect(assetName(asset('a', 'image', 'dawn.png'))).toBe('dawn.png');
    expect(assetName(asset('b', 'image'))).toBe('bbbbbbbbbb');
    expect(assetMeta(asset('a', 'image', 'dawn.png'), () => 'today')).toBe('1536×1024 · 2.1 MB · added today');
    expect(tileLabel(asset('a', 'video'))).toBe('clip');
  });

  it('filters by kind and searches by name or digest', () => {
    const all = [asset('a', 'image', 'dawn.png'), asset('b', 'video', 'harbour.mp4'), asset('c', 'audio')];
    expect(shown(all, 'all', '')).toHaveLength(3);
    expect(shown(all, 'video', '').map(assetName)).toEqual(['harbour.mp4']);
    expect(shown(all, 'all', 'DAWN').map(assetName)).toEqual(['dawn.png']);
    expect(shown(all, 'all', 'ccc').map(assetName)).toEqual(['cccccccccc']);
  });
});
