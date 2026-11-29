import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { AssetRecord, StudioClient } from '../api';
import { useAssetsStore } from './assets';
import { useComposerStore } from './composer';
import { uploadMotionPaths } from './motion-upload';
import { startNewRender } from './new-render';

const paths: AssetRecord = { sha256: 'b'.repeat(64), kind: 'data', media_type: 'application/json', size_bytes: 100, label: 'Paths', added_at: 1 };
const report = { imported: paths.sha256, count: 1, assets: [paths] };
const upload = vi.fn();
describe('Motion path imports', () => {
  beforeEach(() => {
    useComposerStore.getState().reset('ltx-motion');
    useComposerStore.getState().setWorkflow({ pipeline: 'motion_tracks', motion_tracks: {} });
    useAssetsStore.setState({ assets: [], uploading: 0, error: null });
    upload.mockReset();
    setClient({ assets: { upload } } as unknown as StudioClient);
  });
  afterEach(() => { setClient(null); });
  it('attaches verified data by digest and keeps coordinates out of the request', async () => {
    upload.mockResolvedValue(report);
    expect(await uploadMotionPaths(new Blob(['paths']))).toBe(paths.sha256);
    expect(useComposerStore.getState().request().references).toEqual([{ role: 'motion_tracks', asset_sha256: paths.sha256 }]);
    expect(useComposerStore.getState().request().motion_tracks).toEqual({});
  });
  it('never attaches a late upload to a new shot, while retaining the library entry', async () => {
    let finish: ((value: typeof report) => void) | undefined;
    upload.mockImplementation(() => new Promise<typeof report>((resolve) => { finish = resolve; }));
    const saving = uploadMotionPaths(new Blob(['paths']));
    await Promise.resolve();
    startNewRender();
    finish?.(report);
    expect(await saving).toBeNull();
    expect(useComposerStore.getState()).toMatchObject({ references: [], workflow: {} });
    expect(useAssetsStore.getState().assets).toEqual([paths]);
  });
});
