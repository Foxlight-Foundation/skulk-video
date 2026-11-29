import type { AssetRecord } from '../../api';

export type LibraryFilter = 'all' | 'image' | 'video' | 'audio';

/** `2.1 MB`, `640 KB`. */
export const sizeWord = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`);

/** The asset's name: its label, else the digest's first characters. */
export const assetName = (asset: AssetRecord): string => asset.label ?? asset.sha256.slice(0, 10);

/** Assets the filter keeps, then the search. */
export const shown = (assets: readonly AssetRecord[], filter: LibraryFilter, search: string): AssetRecord[] => {
  const needle = search.trim().toLowerCase();
  return assets.filter((asset) => (filter === 'all' || asset.kind === filter) && (needle === '' || assetName(asset).toLowerCase().includes(needle) || asset.sha256.startsWith(needle)));
};

/** The mono line under an asset's name: `1536×1024 · 2.1 MB · added today`. */
export const assetMeta = (asset: AssetRecord, dayLabel: (stamp: number) => string): string => {
  const parts: string[] = [];
  if (asset.width !== undefined && asset.width !== null && asset.height !== undefined && asset.height !== null) {
    parts.push(`${String(asset.width)}×${String(asset.height)}`);
  }
  parts.push(sizeWord(asset.size_bytes));
  parts.push(`added ${dayLabel(asset.added_at)}`);
  return parts.join(' · ');
};

/** The tile's corner label: `IMG`, `CLIP`, `WAV`. */
export const tileLabel = (asset: AssetRecord): string => (asset.kind === 'image' ? 'img' : asset.kind === 'video' ? 'clip' : asset.kind === 'data' ? 'paths' : 'audio');
