import { beforeEach, describe, expect, it } from 'vitest';
import { useComposerStore } from './composer';
import { useMotionPathsStore } from './motion-paths';
import { draftHasWork } from './new-render';

describe('draftHasWork', () => {
  beforeEach(() => {
    useComposerStore.getState().reset();
  });

  it('is false for an untouched draft', () => {
    expect(draftHasWork()).toBe(false);
  });

  it('counts a prompt and an attachment', () => {
    useComposerStore.setState({ prompt: 'A fox' });
    expect(draftHasWork()).toBe(true);
    useComposerStore.setState({ prompt: '   ', references: [{ role: 'reference', sha256: 'a'.repeat(64), label: 'still', kind: 'image' }] });
    expect(draftHasWork()).toBe(true);
  });

  it('counts written scene prompts and a negative prompt, with the main prompt blank', () => {
    const workflow = useComposerStore.getState().workflow;
    useComposerStore.setState({ workflow: { ...workflow, prompt_relay: { segments: [{ prompt: 'dawn', length: 1 }, { prompt: '', length: 1 }] } } });
    expect(draftHasWork()).toBe(true);
    useComposerStore.setState({ workflow: { ...workflow, negative_prompt: 'blur' } });
    expect(draftHasWork()).toBe(true);
    // Empty scenes alone are not work.
    useComposerStore.setState({ workflow: { ...workflow, prompt_relay: { segments: [{ prompt: '', length: 1 }, { prompt: ' ', length: 1 }] } } });
    expect(draftHasWork()).toBe(false);
  });

  it('counts authored motion paths before they become an attachment', () => {
    useMotionPathsStore.getState().add();
    expect(draftHasWork()).toBe(true);
    useComposerStore.getState().reset();
    expect(draftHasWork()).toBe(false);
  });
});
