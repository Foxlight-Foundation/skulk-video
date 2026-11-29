import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { AssetRecord, StudioClient } from '../api';
import { useAssetsStore } from './assets';
import { useComposerStore } from './composer';
import { uploadInpaintMask } from './inpaint-upload';
import { startNewRender } from './new-render';

const mask: AssetRecord = { sha256: 'b'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 100, label: 'Mask', added_at: 1 };
const report = { imported: mask.sha256, count: 1, assets: [mask] };
const upload = vi.fn();
describe('Inpainting mask imports', () => {
  beforeEach(() => {
    useComposerStore.getState().reset('ltx-inpaint');
    useComposerStore.getState().setWorkflow({ pipeline: 'inpaint', inpainting: {} });
    useComposerStore.getState().addReference({ role: 'source', sha256: 'a'.repeat(64), label: 'Source', kind: 'video' });
    useAssetsStore.setState({ assets: [], uploading: 0, error: null });
    upload.mockReset(); setClient({ assets: { upload } } as unknown as StudioClient);
  });
  afterEach(() => { setClient(null); });
  it('keeps source, mask and opening attached as separate bounded assets', async () => {
    upload.mockResolvedValue(report);
    expect(await uploadInpaintMask(new Blob(['mask']))).toBe(mask.sha256);
    const state = useComposerStore.getState();
    expect(state.request().references).toHaveLength(2);
    expect(state.request().inpainting).toEqual({});
    expect(state.request().control_strength).toBeUndefined();
  });
  it('retains the saved asset without attaching a late mask to New render', async () => {
    let finish: ((value: typeof report) => void) | undefined;
    upload.mockImplementation(() => new Promise<typeof report>((resolve) => { finish = resolve; }));
    const saving = uploadInpaintMask(new Blob(['mask'])); await Promise.resolve();
    startNewRender(); finish?.(report);
    expect(await saving).toBeNull();
    expect(useComposerStore.getState()).toMatchObject({ references: [], workflow: {} });
    expect(useAssetsStore.getState().assets).toEqual([mask]);
  });
  it('replacing a source clears its mask while preserving the full-canvas opening', async () => {
    upload.mockResolvedValue(report); await uploadInpaintMask(new Blob(['mask']));
    useComposerStore.getState().setWorkflowSource('first_frame', mask);
    useComposerStore.getState().setWorkflowSource('source', { ...mask, kind: 'video', sha256: 'c'.repeat(64) });
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['first_frame', 'source']);
  });
  it.each(['t2va', 'fl2va'] as const)('clears explicit %s when entering inpainting and clears ref2va on return', (mode) => {
    const state = useComposerStore.getState();
    state.setWorkflow({ pipeline: 'distilled_two_stage' });
    state.setMode(mode);
    state.setWorkflow({ pipeline: 'inpaint', inpainting: {} });
    expect(useComposerStore.getState().mode).toBe('auto');
    expect(useComposerStore.getState().request().mode).toBeUndefined();
    state.setMode('ref2va');
    state.setWorkflowSource('first_frame', mask);
    state.setWorkflow({ pipeline: 'distilled_two_stage', inpainting: null });
    expect(useComposerStore.getState().mode).toBe('auto');
    expect(useComposerStore.getState().request().mode).toBeUndefined();
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['first_frame']);
  });
});
