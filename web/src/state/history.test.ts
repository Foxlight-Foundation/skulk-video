import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useComposerStore } from './composer';
import { COALESCE_MS, GESTURE_MS, HISTORY_LIMIT, useHistoryStore } from './history';

describe('history', () => {
  it('undoes and redoes workflow edits with the shot document', () => {
    useComposerStore.getState().setWorkflow({ pipeline: 'distilled_two_stage', generated_keyframe_interval: 16 });
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState().workflow).toEqual({});
    useHistoryStore.getState().redo();
    expect(useComposerStore.getState().workflow.generated_keyframe_interval).toBe(16);
  });
  beforeEach(() => {
    useComposerStore.getState().reset();
    useHistoryStore.getState().clear();
    vi.useRealTimers();
  });

  it('steps back through edits and forward again, clearing the plan each time', () => {
    vi.useFakeTimers();
    const composer = useComposerStore.getState();
    vi.setSystemTime(1000);
    composer.setPrompt('A fox');
    vi.setSystemTime(2000);
    composer.setMode('fl2va');
    vi.setSystemTime(3000);
    composer.setSeconds(8);
    useComposerStore.setState({ plan: { plan_digest: 'p'.repeat(64), model: 'm', display_name: 'M', mode: 'fl2va', seconds: 8, frames: 192, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 1, audio: true } });
    const history = useHistoryStore.getState();
    expect(history.canUndo()).toBe(true);
    expect(history.canRedo()).toBe(false);
    history.undo();
    expect(useComposerStore.getState()).toMatchObject({ prompt: 'A fox', mode: 'fl2va', seconds: null, plan: null });
    history.undo();
    expect(useComposerStore.getState()).toMatchObject({ prompt: 'A fox', mode: 'auto' });
    history.undo();
    expect(useComposerStore.getState().prompt).toBe('');
    expect(useHistoryStore.getState().canUndo()).toBe(false);
    history.redo();
    history.redo();
    expect(useComposerStore.getState()).toMatchObject({ prompt: 'A fox', mode: 'fl2va', seconds: null });
    // A new edit after stepping back drops what was ahead.
    vi.setSystemTime(4000);
    useComposerStore.getState().setAudio(false);
    expect(useHistoryStore.getState().canRedo()).toBe(false);
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ audio: true, mode: 'fl2va' });
  });

  it('folds typing into one step per pause', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const composer = useComposerStore.getState();
    composer.setPrompt('A');
    vi.setSystemTime(1100);
    composer.setPrompt('A f');
    vi.setSystemTime(1200);
    composer.setPrompt('A fox');
    expect(useHistoryStore.getState().past).toHaveLength(1);
    // Typing that goes on past the pause length, keystroke after keystroke,
    // is still one step: the pause is measured from the last keystroke.
    for (let index = 0; index < 5; index += 1) {
      vi.setSystemTime(1200 + (index + 1) * (COALESCE_MS - 100));
      composer.setPrompt(`A fox${'.'.repeat(index + 1)}`);
    }
    expect(useHistoryStore.getState().past).toHaveLength(1);
    vi.setSystemTime(1200 + 5 * (COALESCE_MS - 100) + COALESCE_MS + 1);
    composer.setPrompt('A fox trots');
    expect(useHistoryStore.getState().past).toHaveLength(2);
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState().prompt).toBe('A fox.....');
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState().prompt).toBe('');
  });

  it('records a seed lock as a step, so undoing an earlier edit keeps the lock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(4000);
    const composer = useComposerStore.getState();
    composer.setPrompt('A fox');
    vi.setSystemTime(4000 + GESTURE_MS + 1);
    composer.toggleSeedLock();
    expect(useComposerStore.getState().seedLocked).toBe(true);
    expect(useHistoryStore.getState().past).toHaveLength(2);
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ prompt: 'A fox', seedLocked: false });
    useHistoryStore.getState().redo();
    expect(useComposerStore.getState().seedLocked).toBe(true);
  });

  it('records a change to the take count, which lives outside the plan', () => {
    vi.useFakeTimers();
    vi.setSystemTime(3000);
    const composer = useComposerStore.getState();
    composer.setTakes(3);
    expect(useHistoryStore.getState().past).toHaveLength(1);
    // The plan a take count leaves alone stays: no replan, no revision, on
    // the way there and on the way back.
    expect(useComposerStore.getState().takes).toBe(3);
    const reviewed = { plan_digest: 'p'.repeat(64), model: 'm', display_name: 'M', mode: 't2va' as const, seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6', estimated_seconds: 272 };
    useComposerStore.setState({ plan: reviewed });
    const revision = useComposerStore.getState().revision;
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ takes: 1, plan: reviewed, revision });
    useHistoryStore.getState().redo();
    expect(useComposerStore.getState().takes).toBe(3);
  });

  it('records a quality click, three writes in one gesture, as one step', () => {
    vi.useFakeTimers();
    vi.setSystemTime(5000);
    const composer = useComposerStore.getState();
    composer.setSeconds(8);
    vi.setSystemTime(5000 + GESTURE_MS + 1);
    composer.setLora('turbo4');
    composer.setSteps(4);
    composer.setLoraStrength(null);
    expect(useHistoryStore.getState().past).toHaveLength(2);
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ seconds: 8, lora: null, steps: null });
  });

  it('records an engine setting as a step, and undoing a preset restores the settings it cleared', () => {
    vi.useFakeTimers();
    vi.setSystemTime(8000);
    const composer = useComposerStore.getState();
    composer.setEngine({ sampler: 'heun', videoShift: 9 });
    expect(useHistoryStore.getState().past).toHaveLength(1);
    vi.setSystemTime(8000 + GESTURE_MS + 1);
    composer.applyQuality({ model: 'h3', name: 'draft', title: 'Draft', adapter: 'turbo4', steps: 4, note: '' });
    expect(useComposerStore.getState()).toMatchObject({ sampler: null, videoShift: null });
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ sampler: 'heun', videoShift: 9 });
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ sampler: null, videoShift: null });
  });

  it('records what the shot follows as a step', () => {
    vi.useFakeTimers();
    vi.setSystemTime(9000);
    const composer = useComposerStore.getState();
    composer.setFollow({ followKind: 'depth', followStrength: 0.7 });
    expect(useHistoryStore.getState().past).toHaveLength(1);
    vi.setSystemTime(9000 + GESTURE_MS + 1);
    composer.setFollow({ followEnd: 0.5 });
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ followKind: 'depth', followStrength: 0.7, followEnd: null });
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ followKind: null, followStrength: null });
  });

  it('does not record a plan landing or a restored draft as a step, and is bounded', () => {
    useComposerStore.setState({ plan: null, error: 'no' });
    expect(useHistoryStore.getState().canUndo()).toBe(false);
    // A restored draft arrives without a revision bump: it is the new beginning.
    useComposerStore.setState({ prompt: 'restored' });
    useComposerStore.getState().setSteps(20);
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState()).toMatchObject({ prompt: 'restored', steps: null });
    vi.useFakeTimers();
    for (let index = 0; index < HISTORY_LIMIT + 10; index += 1) {
      vi.setSystemTime(10000 + index * (GESTURE_MS + 1));
      useComposerStore.getState().setSeed(index);
    }
    expect(useHistoryStore.getState().past).toHaveLength(HISTORY_LIMIT);
  });
});
