import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { AssetRecord, StudioClient } from '../api';
import { useAssetsStore } from './assets';

const record = (sha256: string): AssetRecord => ({ sha256, kind: 'image', media_type: 'image/png', size_bytes: 10, added_at: 1 });

describe('assets store', () => {
  const assets = { list: vi.fn(), upload: vi.fn(), label: vi.fn(), remove: vi.fn(), importPath: vi.fn(), take: vi.fn() };
  beforeEach(() => {
    useAssetsStore.setState({ assets: [], count: 0, truncated: false, loading: false, uploading: 0, error: null });
    for (const fn of Object.values(assets)) {
      fn.mockReset();
    }
    setClient({ assets } as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('lists the library', async () => {
    assets.list.mockResolvedValue({ count: 1, assets: [record('a'.repeat(64))] });
    await useAssetsStore.getState().refresh();
    expect(useAssetsStore.getState().assets).toHaveLength(1);
    expect(useAssetsStore.getState().count).toBe(1);
  });

  it('uploads files one after another and accepts the degraded answer', async () => {
    assets.upload
      .mockResolvedValueOnce({ imported: 'a'.repeat(64), count: 1, assets: [record('a'.repeat(64))] })
      .mockResolvedValueOnce({ imported: 'b'.repeat(64) });
    const landed = await useAssetsStore.getState().upload([new Blob(['1']), new Blob(['2'])]);
    expect(landed).toEqual(['a'.repeat(64), 'b'.repeat(64)]);
    expect(assets.upload).toHaveBeenCalledTimes(2);
    expect(useAssetsStore.getState().assets).toHaveLength(1);
    expect(useAssetsStore.getState().uploading).toBe(0);
  });

  it('keeps going past a refused file and records the reason', async () => {
    assets.upload.mockRejectedValueOnce(new Error('the file is not a media kind the studio accepts')).mockResolvedValueOnce({ imported: 'c'.repeat(64), count: 1, assets: [record('c'.repeat(64))] });
    const landed = await useAssetsStore.getState().upload([new Blob(['x']), new Blob(['y'])]);
    expect(landed).toEqual(['c'.repeat(64)]);
    expect(useAssetsStore.getState().error).toBe('the file is not a media kind the studio accepts');
  });

  it('labels and removes through the child and takes its listing', async () => {
    assets.label.mockResolvedValue({ count: 1, assets: [{ ...record('a'.repeat(64)), label: 'dawn' }] });
    expect(await useAssetsStore.getState().label('a'.repeat(64), 'dawn')).toBe(true);
    expect(assets.label).toHaveBeenCalledWith('a'.repeat(64), 'dawn');
    assets.label.mockRejectedValueOnce(new Error('a label is at most 64 characters'));
    expect(await useAssetsStore.getState().label('a'.repeat(64), 'x'.repeat(65))).toBe(false);
    expect(useAssetsStore.getState().error).toBe('a label is at most 64 characters');
    expect(useAssetsStore.getState().assets[0]?.label).toBe('dawn');
    assets.remove.mockResolvedValue({ count: 0, assets: [] });
    await useAssetsStore.getState().remove('a'.repeat(64));
    expect(useAssetsStore.getState().assets).toHaveLength(0);
  });

  it('keeps the truncation flag when an answer omits it', async () => {
    useAssetsStore.setState({ truncated: true, assets: [record('a'.repeat(64))], count: 300 });
    assets.upload.mockResolvedValueOnce({ imported: 'b'.repeat(64) });
    await useAssetsStore.getState().upload([new Blob(['x'])]);
    expect(useAssetsStore.getState().truncated).toBe(true);
    expect(useAssetsStore.getState().count).toBe(300);
  });

  it('runs a second batch after the first, never beside it', async () => {
    const answers: ((value: unknown) => void)[] = [];
    assets.upload.mockImplementation(() => new Promise((resolve) => { answers.push(resolve); }));
    const first = useAssetsStore.getState().upload([new Blob(['1'])]);
    const second = useAssetsStore.getState().upload([new Blob(['2']), new Blob(['3'])]);
    expect(useAssetsStore.getState().uploading).toBe(3);
    await vi.waitFor(() => {
      expect(assets.upload).toHaveBeenCalledTimes(1);
    });
    answers[0]?.({ imported: 'a'.repeat(64) });
    expect(await first).toEqual(['a'.repeat(64)]);
    await vi.waitFor(() => {
      expect(assets.upload).toHaveBeenCalledTimes(2);
    });
    expect(useAssetsStore.getState().uploading).toBe(2);
    answers[1]?.({ imported: 'b'.repeat(64) });
    await vi.waitFor(() => {
      expect(assets.upload).toHaveBeenCalledTimes(3);
    });
    answers[2]?.({ imported: 'c'.repeat(64) });
    expect(await second).toEqual(['b'.repeat(64), 'c'.repeat(64)]);
    expect(useAssetsStore.getState().uploading).toBe(0);
  });

  it('keeps a failed library read when a reply names only the imported digest', async () => {
    useAssetsStore.setState({ listed: false, listError: 'the studio did not answer' });
    assets.take.mockResolvedValueOnce({ imported: 'a'.repeat(64) });
    await useAssetsStore.getState().adoptTake('op');
    expect(useAssetsStore.getState()).toMatchObject({ listed: false, listError: 'the studio did not answer' });
    assets.take.mockResolvedValueOnce({ assets: [record('a'.repeat(64))], count: 1, imported: 'a'.repeat(64) });
    await useAssetsStore.getState().adoptTake('op');
    expect(useAssetsStore.getState()).toMatchObject({ listed: true, listError: null });
  });

  it('names an upload after its file, and leaves a named asset alone', async () => {
    const digest = 'b'.repeat(64);
    assets.upload.mockResolvedValueOnce({ assets: [record(digest)], count: 1, imported: digest });
    assets.label.mockResolvedValueOnce({ assets: [{ ...record(digest), label: 'dancer.mp4' }], count: 1 });
    await useAssetsStore.getState().upload([new File(['x'], 'dancer.mp4')]);
    expect(assets.label).toHaveBeenCalledWith(digest, 'dancer.mp4');
    expect(useAssetsStore.getState().assets[0]?.label).toBe('dancer.mp4');
    assets.label.mockClear();
    assets.upload.mockResolvedValueOnce({ assets: [{ ...record(digest), label: 'kept' }], count: 1, imported: digest });
    await useAssetsStore.getState().upload([new File(['x'], 'other.mp4')]);
    expect(assets.label).not.toHaveBeenCalled();
  });
});
