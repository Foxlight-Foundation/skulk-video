import { useAssetsStore } from './assets';
import { useComposerStore } from './composer';

/** Attach a saved mask only while the original shot and source still own it. */
export const uploadInpaintMask = async (file: Blob): Promise<string | null> => {
  const before = useComposerStore.getState();
  const source = before.references.find((reference) => reference.role === 'source')?.sha256;
  if (source === undefined || before.workflow.inpainting == null) throw new Error('Choose an inpainting source first.');
  const { revision, model } = before;
  // Named, so the Library and the chips read it as what it is.
  const [digest] = await useAssetsStore.getState().upload([new File([file], 'painted mask.png', { type: file.type || 'image/png' })]);
  if (digest === undefined) throw new Error(useAssetsStore.getState().error ?? 'The mask could not be saved.');
  const current = useComposerStore.getState();
  if (current.revision !== revision || current.model !== model || current.workflow.inpainting == null || current.references.find((reference) => reference.role === 'source')?.sha256 !== source) return null;
  const asset = useAssetsStore.getState().assets.find((item) => item.sha256 === digest && item.kind === 'image');
  if (asset === undefined) throw new Error('The saved mask is missing from the library.');
  current.setWorkflowSource('mask', asset);
  return digest;
};
