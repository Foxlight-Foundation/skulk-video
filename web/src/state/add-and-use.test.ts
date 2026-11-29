import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssetRecord } from '../api';
import { useAssetsStore } from './assets';
import { addAndUse } from './add-and-use';
import { useComposerStore } from './composer';
import { useNoticesStore } from './notices';

describe('add and use', () => {
  const upload = useAssetsStore.getState().upload;
  const refresh = useAssetsStore.getState().refresh;
  afterEach(() => {
    useAssetsStore.setState({ upload, refresh, assets: [] });
  });

  it('hands the first landed file of the kind asked for to the picker', async () => {
    const clip: AssetRecord = { sha256: 'c'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1 };
    useAssetsStore.setState({ assets: [clip], upload: vi.fn().mockResolvedValue([clip.sha256]) });
    const use = vi.fn();
    await addAndUse([new File(['x'], 'clip.mp4')], 'video', use);
    expect(use).toHaveBeenCalledWith(clip);
    use.mockClear();
    await addAndUse([new File(['x'], 'clip.mp4')], 'audio', use);
    expect(use).not.toHaveBeenCalled();
  });

  it('reads the library again when an upload answers with its digest alone', async () => {
    const clip: AssetRecord = { sha256: 'd'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1 };
    useAssetsStore.setState({
      assets: [],
      upload: vi.fn().mockResolvedValue([clip.sha256]),
      refresh: vi.fn().mockImplementation(() => {
        useAssetsStore.setState({ assets: [clip] });
        return Promise.resolve();
      }),
    });
    const use = vi.fn();
    await addAndUse([new File(['x'], 'clip.mp4')], 'video', use);
    expect(use).toHaveBeenCalledWith(clip);
    // A library that still cannot be read says where the file went.
    useAssetsStore.setState({ assets: [], refresh: vi.fn().mockResolvedValue(undefined) });
    use.mockClear();
    await addAndUse([new File(['x'], 'clip.mp4')], 'video', use);
    expect(use).not.toHaveBeenCalled();
    expect(useNoticesStore.getState().notices.some((notice) => notice.title.startsWith('the file was added to the library'))).toBe(true);
  });

  it('leaves the file in the library alone when the shot changed while it uploaded', async () => {
    const clip: AssetRecord = { sha256: 'c'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1 };
    let finish: (digests: string[]) => void = () => undefined;
    useAssetsStore.setState({ assets: [clip], upload: vi.fn().mockImplementation(() => new Promise<string[]>((resolve) => { finish = resolve; })) });
    const use = vi.fn();
    const adding = addAndUse([new File(['x'], 'clip.mp4')], 'video', use);
    useComposerStore.getState().setPrompt('a different shot');
    finish([clip.sha256]);
    await adding;
    expect(use).not.toHaveBeenCalled();
  });
});
