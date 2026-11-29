import { useComposerStore } from './composer';
import { useGraphStore } from './graph';
import { useHistoryStore } from './history';
import { useMotionPathsStore } from './motion-paths';
import { useRefinerStore } from './refiner';
import { tell } from './notices';
import { useSessionStore } from './session';

/** Start a clean shot on the selected model; library, takes and remote jobs remain available. */
export const startNewRender = (): void => {
  const composer = useComposerStore.getState();
  composer.reset(composer.model);
  // A previous prompt rewrite must not reappear on the new document when it finishes.
  useRefinerStore.getState().dismiss();
  useHistoryStore.getState().clear();
  useGraphStore.getState().select(null);
  useSessionStore.getState().newDraft();
  tell('New render started', 'Your takes and library are unchanged.');
  // The workspace remounts under the new draft version; the prompt is where
  // the new shot begins, so focus moves there once it has.
  setTimeout(() => {
    document.querySelector<HTMLElement>('[aria-label="Prompt"]')?.focus();
  }, 0);
};

/** Whether starting over would throw away work: any written prompt, scene or negative prompt, or an attachment. */
export const draftHasWork = (): boolean => {
  const composer = useComposerStore.getState();
  const written = (text: string | null | undefined): boolean => (text ?? '').trim() !== '';
  return (
    written(composer.prompt)
    || composer.references.length > 0
    || useMotionPathsStore.getState().paths.length > 0
    || written(composer.workflow.negative_prompt)
    || (composer.workflow.prompt_relay?.segments ?? []).some((segment) => written(segment.prompt))
  );
};
