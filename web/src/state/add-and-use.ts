import type { AssetRecord } from '../api';
import { useAssetsStore } from './assets';
import { useComposerStore } from './composer';
import { useSessionStore } from './session';
import { warn } from './notices';

/**
 * Adds files to the library and hands the first one of `kind` that landed to
 * `attach`, as a picker does when the library had nothing to offer it. The
 * file is attached only to the shot that asked: if the draft changed while it
 * uploaded (another workflow, a new render), it stays in the library alone.
 */
export const addAndUse = async (files: File[], kind: AssetRecord['kind'], attach: (asset: AssetRecord) => void): Promise<void> => {
  const { revision } = useComposerStore.getState();
  const { draftVersion } = useSessionStore.getState();
  const landed = await useAssetsStore.getState().upload(files);
  const unchanged = (): boolean => useComposerStore.getState().revision === revision && useSessionStore.getState().draftVersion === draftVersion;
  if (!unchanged()) return;
  const find = (): AssetRecord | undefined => useAssetsStore.getState().assets.find((candidate) => landed.includes(candidate.sha256) && candidate.kind === kind);
  let asset = find();
  // An upload can land while the listing after it fails, answering with the
  // digest alone; the library is read again before the file is given up on.
  if (asset === undefined && landed.some((digest) => !useAssetsStore.getState().assets.some((candidate) => candidate.sha256 === digest))) {
    await useAssetsStore.getState().refresh();
    if (!unchanged()) return;
    asset = find();
    if (asset === undefined) {
      warn('the file was added to the library, but the library could not be read; choose it from the list once it shows');
      return;
    }
  }
  if (asset !== undefined) attach(asset);
};
