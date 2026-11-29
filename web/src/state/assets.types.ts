import type { AssetRecord } from '../api';

export interface AssetsState {
  assets: AssetRecord[];
  /** Assets in the library, listed or not. */
  count: number;
  truncated: boolean;
  loading: boolean;
  /** Files still to upload, then the one uploading. */
  uploading: number;
  error: string | null;
  /** The library has been read at least once, so an empty list means an empty library. */
  listed: boolean;
  /** Why the last read of the library failed; cleared by the next one that succeeds. */
  listError: string | null;
  refresh: () => Promise<void>;
  /** Uploads files one after another; each success refreshes the list. Returns the digests that landed. */
  upload: (files: readonly Blob[]) => Promise<string[]>;
  /** An empty label clears it. */
  /** Resolves false when the child refused the label; the reason is in `error`. */
  label: (assetSha256: string, label: string) => Promise<boolean>;
  remove: (assetSha256: string) => Promise<void>;
  /**
   * Adds a finished take's clip to the library so a shot can follow it.
   * Resolves the asset it became, or null when the child refused (the reason
   * is in `error`).
   */
  adoptTake: (operationId: string) => Promise<AssetRecord | null>;
}
