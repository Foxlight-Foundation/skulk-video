import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { StudioClient } from '../api';
import { useNoticeStore } from './notice';

describe('notice store', () => {
  const noticeText = vi.fn();
  beforeEach(() => {
    useNoticeStore.setState({ text: null, loading: false, error: null });
    noticeText.mockReset();
    setClient({ media: { noticeText } } as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('reads the notice once and keeps it', async () => {
    noticeText.mockResolvedValue('Powered by MiniMax H3.');
    await useNoticeStore.getState().load();
    await useNoticeStore.getState().load();
    expect(noticeText).toHaveBeenCalledTimes(1);
    expect(useNoticeStore.getState().text).toBe('Powered by MiniMax H3.');
  });

  it('records a failure and can try again', async () => {
    noticeText.mockRejectedValueOnce(new Error('not found')).mockResolvedValueOnce('later');
    await useNoticeStore.getState().load();
    expect(useNoticeStore.getState().error).toBe('not found');
    await useNoticeStore.getState().load();
    expect(useNoticeStore.getState().text).toBe('later');
  });
});
