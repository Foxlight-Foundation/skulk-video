import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTICE_MS, NOTICES_SHOWN, tell, useNoticesStore, warn } from './notices';

describe('notices store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useNoticesStore.setState({ notices: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps a notice until it is dismissed or expires', () => {
    const id = useNoticesStore.getState().notify({ tone: 'live', title: 'Shot 01 · take 2 finished' });
    warn('render refused', 'the model is not placed');
    tell('queued 3 of 3');
    expect(useNoticesStore.getState().notices.map((notice) => notice.tone)).toEqual(['live', 'danger', 'info']);
    useNoticesStore.getState().dismiss(id);
    expect(useNoticesStore.getState().notices).toHaveLength(2);
    vi.advanceTimersByTime(NOTICE_MS);
    // A refusal stays to be read and acted on; only closing it removes it.
    expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toEqual(['render refused']);
  });

  it('never stacks the same refusal twice, and lets the oldest passing notice give way', () => {
    warn('render refused', 'the model is not placed');
    warn('render refused', 'the model is not placed');
    expect(useNoticesStore.getState().notices).toHaveLength(1);
    for (const n of [1, 2, 3, 4]) tell(`queued ${String(n)}`);
    const titles = useNoticesStore.getState().notices.map((notice) => notice.title);
    expect(titles).toHaveLength(NOTICES_SHOWN);
    expect(titles).toEqual(['render refused', 'queued 2', 'queued 3', 'queued 4']);
  });

  it('tells two failed takes apart even when they say the same', () => {
    const open = () => undefined;
    useNoticesStore.getState().notify({ tone: 'danger', title: 'take · seed 7 failed', body: 'the render failed on the host', action: 'Open', onAction: open });
    useNoticesStore.getState().notify({ tone: 'danger', title: 'take · seed 7 failed', body: 'the render failed on the host', action: 'Open', onAction: open });
    expect(useNoticesStore.getState().notices).toHaveLength(2);
  });

  it('always shows the newest notice, even behind four refusals', () => {
    for (const n of [1, 2, 3, 4]) warn(`refused ${String(n)}`);
    tell('prompt copied');
    const titles = useNoticesStore.getState().notices.map((notice) => notice.title);
    expect(titles).toContain('prompt copied');
    expect(titles).toHaveLength(NOTICES_SHOWN);
    expect(titles).not.toContain('refused 1');
  });
});
