import { useState } from 'react';
import { PROMPT_MAX_CHARS, promptLength } from '../../api';
import { tell, useComposerStore, useReadinessStore, useRefinerStore, useSessionStore, warn } from '../../state';
import { renderHint } from './facts';
import { unreadyWord } from '../../app/fleet';

/**
 * Plan, render and refine for the shot being written, with one launch and
 * one refinement start at a time; the compose screen and the graph's bar
 * share these.
 */
export const useComposeActions = () => {
  const composer = useComposerStore();
  const report = useReadinessStore((state) => state.report);
  const family = report?.engines?.find((engine) => engine.model === (composer.model ?? report.default_model))?.family;
  const refinerActive = useRefinerStore((state) => state.operationId !== null || state.error !== null);
  const startRefine = useRefinerStore((state) => state.start);
  const showView = useSessionStore((state) => state.showView);
  const [launching, setLaunching] = useState(false);
  const [refining, setRefining] = useState(false);

  const plan = composer.plan;
  const empty = composer.prompt.trim().length === 0;
  // A prompt past the child's bound is refused at the door, so neither plan
  // nor render offers to try; the surface counts the overflow down.
  const overLong = promptLength(composer.prompt) > PROMPT_MAX_CHARS;
  const canRender = plan !== null && plan.render_host !== undefined && plan.render_host !== null && !composer.planning && !launching && !overLong;
  const canPlan = !empty && !composer.planning && !overLong;
  const canRefine = family !== 'ltx-2.5' && !empty && !refinerActive && !refining && !overLong;

  const render = async (): Promise<void> => {
    if (launching || !canRender) {
      return;
    }
    setLaunching(true);
    try {
      const started = await composer.render();
      if (started.length > 0) {
        tell(started.length > 1 ? `queued ${String(started.length)} takes` : 'render queued');
        // A launch from the graph stays on the graph; anywhere else the queue
        // is watched from compose.
        if (useSessionStore.getState().view !== 'graph') {
          showView('compose');
        }
      }
    } finally {
      setLaunching(false);
    }
  };

  /** Returns the editor the operator must fill first, when the refinement was refused locally. */
  const refine = (): 'length' | null => {
    const request = composer.request();
    if (request.seconds === undefined && composer.references.some((reference) => reference.role === 'keyframe')) {
      warn('set the clip length to refine with timed keyframes');
      return 'length';
    }
    const { prompt, references, mode, seconds } = request;
    setRefining(true);
    void startRefine({ prompt, references: references ?? [], ...(mode === undefined || mode === null ? {} : { mode }), ...(seconds === undefined || seconds === null ? {} : { seconds }) }).finally(() => {
      setRefining(false);
    });
    return null;
  };

  return {
    plan,
    empty,
    canRender,
    canPlan,
    canRefine,
    launching,
    hint: renderHint(composer.prompt, plan, composer.planning, unreadyWord(plan?.model ?? null, report)),
    /** The last plan or render refusal, shown beside Plan until the next edit clears it. */
    refusal: composer.error,
    review: () => void composer.review(),
    render,
    refine,
  };
};
