// GENERATED from schemas/video-studio-assets-report-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * The library after a verb: its assets, newest first, bounded.
 */
export interface AssetsReport {
  assets?: AssetRecord[];
  /**
   * Assets in the library, listed or not.
   */
  count: number;
  /**
   * Digest of the asset an import produced.
   */
  imported?: string | null;
  truncated?: boolean;
}
/**
 * One library asset, addressed by its content digest.
 */
export interface AssetRecord {
  /**
   * Unix time the asset entered the library.
   */
  added_at: number;
  /**
   * A clip's frame rate, from its container's frame durations.
   */
  fps?: number | null;
  /**
   * A clip's frame count, from its container.
   */
  frame_count?: number | null;
  /**
   * Image or clip height as shown, pixels.
   */
  height?: number | null;
  kind: 'image' | 'video' | 'audio' | 'data';
  label?: string | null;
  media_type: string;
  /**
   * A clip's length in seconds.
   */
  seconds?: number | null;
  sha256: string;
  size_bytes: number;
  /**
   * Image or clip width as shown, pixels.
   */
  width?: number | null;
}
