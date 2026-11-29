import type { AssetRecord } from '../api';

/**
 * A library clip's facts as one line: `512×512 · 24 fps · 121 frames · 5.0 s`.
 * Nothing when the library could not read them.
 */
export const clipFactsWord = (asset: AssetRecord | undefined): string | undefined => {
  if (asset === undefined || asset.kind !== 'video') return undefined;
  const parts = [
    asset.width != null && asset.height != null ? `${String(asset.width)}×${String(asset.height)}` : null,
    asset.fps != null ? `${String(Number(asset.fps.toFixed(3)))} fps` : null,
    asset.frame_count != null ? `${String(asset.frame_count)} frames` : null,
    asset.seconds != null ? `${asset.seconds.toFixed(1)} s` : null,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? undefined : parts.join(' · ');
};
