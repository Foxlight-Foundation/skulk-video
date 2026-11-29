import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { StudioClient } from '../api';
import { useRenderStore } from '../state';
import { IDLE_LIST_MS, useStudioBoot } from './boot';

const empty = { operations: [], next_offset: null, active: 0, outstanding: 0 };

describe('studio boot', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    useRenderStore.getState().stopPolling();
    setClient(null);
  });

  it('lists the renders every minute while idle, and when the page is looked at again', () => {
    vi.useFakeTimers();
    setClient({
      readiness: vi.fn().mockResolvedValue({ ready: true, api_reachable: true }),
      assets: { list: vi.fn().mockResolvedValue({ count: 0, assets: [] }) },
      render: { list: vi.fn().mockResolvedValue(empty) },
      refine: { list: vi.fn().mockResolvedValue(empty) },
      takes: { list: vi.fn().mockResolvedValue({ kept: [], deleted: [] }) },
    } as unknown as StudioClient);
    const poll = vi.spyOn(useRenderStore.getState(), 'startPolling');
    const { unmount } = renderHook(() => { useStudioBoot(); });
    const atBoot = poll.mock.calls.length;
    vi.advanceTimersByTime(IDLE_LIST_MS);
    expect(poll.mock.calls.length).toBe(atBoot + 1);
    window.dispatchEvent(new Event('focus'));
    expect(poll.mock.calls.length).toBe(atBoot + 2);
    unmount();
    vi.advanceTimersByTime(IDLE_LIST_MS);
    expect(poll.mock.calls.length).toBe(atBoot + 2);
  });
});
