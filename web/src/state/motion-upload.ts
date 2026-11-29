import { useAssetsStore } from './assets';
import { useComposerStore } from './composer';

/** Upload path media and attach it only to the unchanged shot that requested it. */
export const uploadMotionPaths = async (file: Blob): Promise<string | null> => {
  const before = useComposerStore.getState();
  const { revision, model } = before;
  // Named, so the Library and the chips read it as what it is.
  const digests = await useAssetsStore.getState().upload([new File([file], 'motion paths.json', { type: file.type || 'application/json' })]);
  const digest = digests[0];
  if (digest === undefined) throw new Error(useAssetsStore.getState().error ?? 'The path import did not finish.');
  const current = useComposerStore.getState();
  if (current.revision !== revision || current.model !== model || current.workflow.motion_tracks == null) return null;
  const asset = useAssetsStore.getState().assets.find((item) => item.sha256 === digest && item.kind === 'data');
  if (asset === undefined) throw new Error('The imported path file is not available in the library.');
  current.setWorkflowSource('motion_tracks', asset);
  return digest;
};
