import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { RenderPlan, StudioClient } from '../api';
import { useAssetsStore } from './assets';
import { useComposerStore } from './composer';
import { useHistoryStore } from './history';
import { startNewRender } from './new-render';
import { useRenderStore } from './operations';
import { useRefinerStore } from './refiner';
import { useSessionStore } from './session';

describe('new render', () => {
  beforeEach(() => {
    useComposerStore.getState().reset();
    useRefinerStore.getState().dismiss();
    useSessionStore.setState({ workspace: 'graph', draftVersion: 0 });
  });

  it('starts a separate shot without changing assets or running renders', () => {
    const composer = useComposerStore.getState();
    composer.load({ prompt: 'Old shot', model: 'ltx', seed: 7, seconds: 2, pipeline: 'retake', editing: { operation: 'retake', start_seconds: 0, end_seconds: 1, regenerate_audio: false }, references: [{ role: 'source', asset_sha256: 'a'.repeat(64) }] }, []);
    composer.setTakes(4);
    useRefinerStore.setState({ operationId: 'old-refinement', refined: 'Old rewrite' });
    useSessionStore.setState({ view: 'detail', selectedRenderId: 'old-take', freshRenderId: 'running-take' });
    const assets = useAssetsStore.getState();
    const renders = useRenderStore.getState();

    startNewRender();

    expect(useComposerStore.getState()).toMatchObject({ prompt: '', model: 'ltx', seed: null, seedLocked: false, seconds: null, takes: 1, references: [], workflow: {}, plan: null, error: null });
    expect(useRefinerStore.getState()).toMatchObject({ operationId: null, refined: null });
    expect(useSessionStore.getState()).toMatchObject({ view: 'graph', workspace: 'graph', draftVersion: 1, selectedRenderId: null, freshRenderId: null });
    expect(useHistoryStore.getState().canUndo()).toBe(false);
    expect(useAssetsStore.getState()).toBe(assets);
    expect(useRenderStore.getState()).toBe(renders);
  });

  it('does not install a late plan onto the new shot', async () => {
    let answer: ((plan: RenderPlan) => void) | undefined;
    setClient({ plan: vi.fn().mockImplementation(() => new Promise<RenderPlan>((resolve) => { answer = resolve; })) } as unknown as StudioClient);
    try {
      useComposerStore.getState().setPrompt('Old shot');
      const review = useComposerStore.getState().review();
      startNewRender();
      answer?.({ plan_digest: 'old', seed: 7 } as RenderPlan);
      await review;
      expect(useComposerStore.getState()).toMatchObject({ prompt: '', seed: null, plan: null, planning: false });
    } finally {
      setClient(null);
    }
  });
  it('clears Union controls and attached maps in both workspaces', () => {
    for (const workspace of ['graph', 'compose'] as const) {
      useSessionStore.setState({ workspace });
      useComposerStore.getState().load({ prompt: 'Union take', model: 'ltx-union', union_control: { guide: 'pose', preprocessed: true }, references: [{ role: 'control', asset_sha256: 'b'.repeat(64) }] }, []);
      startNewRender();
      expect(useComposerStore.getState()).toMatchObject({ model: 'ltx-union', workflow: {}, references: [], prompt: '' });
      expect(useSessionStore.getState().workspace).toBe(workspace);
    }
  });
});
