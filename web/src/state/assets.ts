import { create } from 'zustand';
import { getClient } from '../api/instance';
import { StudioApiError, type AssetsReport } from '../api';
import type { AssetsState } from './assets.types';

const message = (error: unknown): string => (error instanceof StudioApiError || error instanceof Error ? error.message : 'the studio did not answer');

/** The asset library as the child lists it, newest first. */
export const useAssetsStore = create<AssetsState>()((set, get) => {
  // Upload batches run one after another.
  let queue: Promise<void> = Promise.resolve();
  const take = (report: Partial<AssetsReport>): void => {
    set({
      assets: report.assets ?? get().assets,
      count: report.count ?? get().count,
      truncated: report.truncated ?? get().truncated,
      loading: false,
      error: null,
      // Only a reply that lists the library says what it holds; a degraded
      // import reply names just the digest and leaves the read state alone.
      ...(report.assets === undefined ? {} : { listed: true, listError: null }),
    });
  };

  return {
    assets: [],
    count: 0,
    truncated: false,
    loading: false,
    uploading: 0,
    error: null,
    listed: false,
    listError: null,

    adoptTake: async (operationId) => {
      try {
        const report = await getClient().assets.take(operationId);
        take(report);
        const imported = report.imported ?? null;
        return imported === null ? null : ((report.assets ?? []).find((asset) => asset.sha256 === imported) ?? null);
      } catch (error: unknown) {
        set({ error: message(error) });
        return null;
      }
    },

    refresh: async () => {
      set({ loading: true });
      try {
        take(await getClient().assets.list());
      } catch (error: unknown) {
        set({ loading: false, error: message(error), listError: message(error) });
      }
    },

    upload: (files) => {
      // Files chosen while an earlier batch is still going wait their turn:
      // the child takes one upload at a time, and the count stays honest.
      set({ uploading: get().uploading + files.length, error: null });
      const batch = queue.then(async () => {
        const landed: string[] = [];
        let failure: string | null = null;
        for (const file of files) {
          try {
            // The answer carries the listing when the child could produce it
            // and only the digest otherwise; either way the import landed.
            const report = await getClient().assets.upload(file);
            landed.push(report.imported);
            take(report);
            // A file keeps its own name in the library unless it already has
            // one there; a name is a convenience, so a refused label is let go.
            const name = file instanceof File ? file.name.trim().slice(0, 64) : '';
            const listed = get().assets.find((asset) => asset.sha256 === report.imported);
            if (name !== '' && listed !== undefined && (listed.label === undefined || listed.label === null)) {
              try {
                take(await getClient().assets.label(report.imported, name));
              } catch {
                // The asset landed; only its name did not.
              }
            }
          } catch (error: unknown) {
            failure = message(error);
          }
          set({ uploading: get().uploading - 1 });
        }
        // A later success lists the library again; the refusal still stands.
        set({ error: failure });
        return landed;
      });
      queue = batch.then(() => undefined, () => undefined);
      return batch;
    },

    label: async (assetSha256, label) => {
      try {
        take(await getClient().assets.label(assetSha256, label));
        return true;
      } catch (error: unknown) {
        set({ error: message(error) });
        return false;
      }
    },

    remove: async (assetSha256) => {
      try {
        take(await getClient().assets.remove(assetSha256));
      } catch (error: unknown) {
        set({ error: message(error) });
      }
    },
  };
});
