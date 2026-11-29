import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { PROMPT_MAX_CHARS, promptLength, type RenderPlan } from '../../api';
import { getClient } from '../../api/instance';
import { selectedHost, MODEL_ABBR, modelWord } from '../../app/fleet';
import { Button } from '../../components/Button';
import { FramePicker } from '../../components/FramePicker';
import { LengthSlider } from '../../components/LengthSlider';
import { NodeEditor } from '../../components/NodeEditor';
import { PromptSurface } from '../../components/PromptSurface';
import { SeedControl } from '../../components/SeedControl';
import { SegmentedControl } from '../../components/SegmentedControl';
import { FollowEditor } from '../../components/FollowEditor';
import { RegionEditor } from '../../components/RegionEditor';
import { QualityEditor } from '../../components/QualityEditor';
import { LtxControls } from '../../components/LtxControls';
import { StepsControl } from '../../components/StepsControl';
import { TakesControl } from '../../components/TakesControl';
import { Toggle } from '../../components/Toggle';
import { ComposeBar } from '../../components/ComposeBar';
import { FactGrid } from '../../components/FactGrid';
import { ModelPicker } from '../../components/ModelPicker';
import { NodeAssetRow } from '../../components/NodeAssetRow';
import { backgroundImage } from '../../components/backgroundImage';
import { NodeCanvas, ZOOM_MAX, ZOOM_MIN } from '../../components/NodeCanvas';
import { LEGAL_FOOTER_HEIGHT } from '../../components/LegalFooter';
import { NodeCard } from '../../components/NodeCard';
import { Port } from '../../components/Port';
import { ProgressBar } from '../../components/ProgressBar';
import { Wire } from '../../components/Wire';
import { COLLAPSED_PORT_TOP, excerpt, extent, NODE_WIDTHS, outsideFrame, planRipple, portCentre, requestDiff, shotGraph, stepsWithChanges, tidyLayout, timing, type GraphNode, type Position } from '../../graph';
import { EDITOR_ROOM, editorPlace } from './placement';
import { isLtxCard, referenceLabel, useAssetsStore, useComposerStore, useGraphStore, useHistoryStore, useReadinessStore, useRefinerStore, useRenderStore, useSessionStore, warn, type Mode } from '../../state';
import { ReferencePicker } from '../Compose/ReferencePicker';
import { attachSourceAudio } from '../../state/source-audio';
import { useComposeActions } from '../Compose/actions';
import { RefineReview } from '../Compose/RefineReview';
import { TRY_SHOTS } from '../FirstRun/shots';
import { frameWord, lengthWord, MODES, seedWord, stepsWord } from '../Compose/facts';
import { qualityModel } from '../Compose/quality';
import { followModel } from '../Compose/follow';
import { regionModel } from '../Compose/region';
import { MODIFIER } from '../../app/keys';

const Root = styled.div`
  position: relative;
  /* The window less the bar and the legal line, so the canvas fills what is
     left and the page never scrolls. */
  height: calc(100vh - ${({ theme }) => theme.layout.topbar} - ${LEGAL_FOOTER_HEIGHT});
  display: flex;
  flex-direction: column;
`;

/** The canvas fills the frame; the view pans and zooms inside it, so nothing scrolls. */
const CanvasFrame = styled.div`
  flex: 1;
  min-height: 0;
  /* Clipped, never scrolled: focus landing in a picker that hangs past the
     edge must not shove the whole canvas up to show it. */
  overflow: clip;
  position: relative;
`;

/** Input types with an undo of their own, which Command Z is left to. */
const WRITING_INPUTS = new Set(['text', 'search', 'url', 'email', 'password', 'number', 'tel']);

/** The room an editor wants beneath a node before it goes above instead. */

/** What the frame measures as under a test runner that lays nothing out: the design's artboard. */
const FALLBACK_FRAME = { width: 1280, height: 686 } as const;
const FIT_MARGIN = 40;

/** The view that holds a box in a frame, centred, or nothing for an empty box. */
const fittedView = (
  box: { left: number; top: number; width: number; height: number },
  frame: { width: number; height: number },
): { zoom: number; x: number; y: number } | null => {
  if (box.width === 0 || box.height === 0) {
    return null;
  }
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.min((frame.width - FIT_MARGIN) / box.width, (frame.height - FIT_MARGIN) / box.height, 1.5)));
  // The box is centred in the frame, wherever the nodes stand.
  return { zoom, x: Math.round((frame.width - box.width * zoom) / 2 - box.left * zoom), y: Math.round((frame.height - box.height * zoom) / 2 - box.top * zoom) };
};

const Summary = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  width: 100%;
  padding: 10px 14px;
  border: 0;
  background: rgba(147, 174, 223, 0.06);
  font-family: ${({ theme }) => theme.font.sans};
  text-align: left;
  color: ${({ theme }) => theme.color.text.heading};
  cursor: pointer;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Abbr = styled.span`
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.surface.selected};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  color: ${({ theme }) => theme.color.starlight};
`;

const Name = styled.span`
  font-size: 13.5px;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
`;

const Mono = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
`;

/** The intent's text; a button, because it opens the writing surface. */
const Body = styled.button`
  display: block;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  background: transparent;
  text-align: left;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: 1.5;
  color: ${({ theme }) => theme.color.text.heading};
  overflow-wrap: anywhere;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Rows = styled.div`
  padding: 8px 14px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  & > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  & span:first-child {
    color: ${({ theme }) => theme.color.text.muted};
  }
`;

/** The sources list is bounded so a long shot stays above the intent node; it scrolls past four rows. */
const SourceList = styled.div`
  max-height: 112px;
  overflow-y: auto;
`;

/** The output's still; a button while there is a take to open. */
/** A fact on the model node: a button that opens its editor; amber while a plan just changed it. */
const FactButton = styled.button<{ $changed: boolean }>`
  border: 0;
  padding: 0;
  background: transparent;
  font: inherit;
  color: ${({ $changed, theme }) => ($changed ? theme.color.foxlight : 'inherit')};
  border-bottom: 1px dotted ${({ theme }) => theme.color.line.strong};
  cursor: pointer;
  text-align: left;
  transition: color 1.2s ${({ theme }) => theme.motion.ease};
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

const SourceRowFrame = styled.div`
  display: flex;
  align-items: center;
  & > :first-child {
    flex: 1;
    min-width: 0;
  }
`;

const Remove = styled.button`
  flex: none;
  width: 22px;
  height: 22px;
  margin-right: 8px;
  border: 0;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  color: ${({ theme }) => theme.color.text.label};
  font-family: ${({ theme }) => theme.font.mono};
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.color.fill.hover};
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/** The sources node's add control, in the slot the design drew for dropping files. */
const AddSource = styled.button`
  display: block;
  width: calc(100% - 24px);
  margin: 6px 12px 10px;
  padding: 6px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px dashed ${({ theme }) => theme.color.line.strong};
  background: transparent;
  text-align: center;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.caption};
  color: ${({ theme }) => theme.color.text.label};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
    border-color: ${({ theme }) => theme.color.line.control};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/** The model node's row that unfolds the engine chain. */
const Unfold = styled.button`
  display: flex;
  justify-content: space-between;
  width: 100%;
  padding: 6px 14px 8px;
  border: 0;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
  background: transparent;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/** The chain's stages, one per row, under the facts. */
const Chain = styled.dl`
  margin: 0;
  padding: 4px 14px 10px;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 10px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  & > dt {
    color: ${({ theme }) => theme.color.text.label};
    text-transform: uppercase;
    letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  }
  & > dd {
    margin: 0;
    color: ${({ theme }) => theme.color.text.body};
    overflow-wrap: anywhere;
  }
`;

/** A take's still on its branch node; a button, because it opens the take. */
const Still = styled.button.attrs<{ $url: string | undefined; $failed: boolean }>(({ $url }) => backgroundImage($url))`
  display: flex;
  width: calc(100% - 28px);
  margin: 10px 14px 6px;
  padding: 0;
  aspect-ratio: 16 / 9;
  border-radius: ${({ theme }) => theme.radius.md};
  background-color: ${({ theme }) => theme.color.surface.raised};
  background-size: cover;
  background-position: center;
  border: 1px ${({ $url, $failed, theme }) => ($failed ? `solid ${theme.color.line.danger}` : $url === undefined ? `dashed ${theme.color.line.strong}` : `solid ${theme.color.line.card}`)};
  align-items: center;
  justify-content: center;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  color: ${({ $failed, theme }) => ($failed ? theme.color.danger : theme.color.text.label)};
  cursor: pointer;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const GuideAction = styled.button`
  display: block;
  width: 100%;
  padding: 7px 14px 9px;
  border: 0;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
  background: transparent;
  text-align: left;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.foxlight};
  cursor: pointer;
  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.color.foxlightHot};
  }
  &:disabled {
    color: ${({ theme }) => theme.color.text5};
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const CancelTake = styled.button`
  display: block;
  width: 100%;
  margin-top: 6px;
  padding: 4px 0;
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: 12px;
  color: ${({ theme }) => theme.color.text.body};
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.color.fill.danger};
    border-color: ${({ theme }) => theme.color.line.danger};
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Notes = styled.ul`
  margin: 0;
  padding: 8px 14px 10px;
  list-style: none;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: 1.45;
  & > li + li {
    margin-top: 4px;
  }
`;

const Warning = styled.li`
  color: ${({ theme }) => theme.color.foxlight};
`;

const Notice = styled.li`
  color: ${({ theme }) => theme.color.text.label};
`;

const Starts = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[2]};
  margin-top: ${({ theme }) => theme.space[4]};
`;

const StartsLabel = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Start = styled.button`
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid ${({ theme }) => theme.color.line.card};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface.card};
  text-align: left;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.text.heading};
  cursor: pointer;
  & > span {
    display: block;
    margin-top: 2px;
    font-size: ${({ theme }) => theme.font.size.caption};
    color: ${({ theme }) => theme.color.text.label};
  }
  &:hover {
    border-color: ${({ theme }) => theme.color.line.strong};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/** The model node's fact labels and the editors they open. */
const FIELD_OF: Record<string, Extract<Editing, { node: 'model' }>['field']> = { MODE: 'mode', LENGTH: 'length', FRAME: 'frame', STEPS: 'quality', WORKFLOW: 'quality', FOLLOWS: 'follow', REGION: 'region', SEED: 'seed', AUDIO: 'audio', TAKES: 'takes' };

/** Which control is open, and under which node. */
type Editing = { node: 'model'; field: 'mode' | 'length' | 'frame' | 'quality' | 'follow' | 'region' | 'seed' | 'audio' | 'takes' } | { node: 'intent'; field: 'prompt' } | { node: 'sources'; field: 'reference' } | { node: 'guide'; field: 'review' };

const Output = styled.button.attrs<{ $url: string | undefined; $failed: boolean }>(({ $url }) => backgroundImage($url))`
  display: flex;
  width: calc(100% - 28px);
  margin: 10px 14px 6px;
  padding: 0;
  cursor: pointer;
  &:disabled {
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
  aspect-ratio: 16 / 9;
  border-radius: ${({ theme }) => theme.radius.md};
  background-color: ${({ theme }) => theme.color.surface.raised};
  background-size: cover;
  background-position: center;
  border: 1px ${({ $url, $failed, theme }) => ($failed ? `solid ${theme.color.line.danger}` : $url === undefined ? `dashed ${theme.color.line.strong}` : `solid ${theme.color.line.card}`)};
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  color: ${({ $failed, theme }) => ($failed ? theme.color.danger : theme.color.text.label)};
`;

/** The model picker's width, as its component draws itself. */
const PICKER_WIDTH = 280;

// The picker's place follows the view, so it goes through attrs as inline
// style. It hangs under the model node, or above it when the frame has no
// room beneath, and takes the room the frame has on that side, so no part
// of its list is clipped out of reach; a long list scrolls inside.
const Picker = styled.div.attrs<{ $x: number; $y: number; $above: boolean }>(({ $x, $y, $above }) => ({
  style: {
    left: `${String($x)}px`,
    top: `${String($y)}px`,
    transform: $above ? 'translateY(-100%)' : undefined,
    maxHeight: $above ? `${String($y - 12)}px` : `calc(100% - ${String($y)}px - 12px)`,
  },
}))`
  position: absolute;
  overflow-y: auto;
  z-index: 3;
`;

/** In the column below the canvas, so the canvas tools and legend stay clear of it. */
const Bar = styled.div`
  flex: none;
`;

/** Where a node sits: where the operator put it, else where tidy puts it. */
const placed = (nodes: readonly GraphNode[], moved: Record<string, Position>): Record<string, Position> => {
  const tidy = tidyLayout(nodes);
  const result: Record<string, Position> = {};
  for (const node of nodes) {
    result[node.id] = moved[node.id] ?? tidy[node.id] ?? { x: 80, y: 90 };
  }
  return result;
};

/** The same shot as a typed chain: sources, intent, guide, model, output; the bar beneath. */
export const Graph = () => {
  const composer = useComposerStore();
  const report = useReadinessStore((state) => state.report);
  const refiner = useRefinerStore((state) => state.status);
  const rows = useRenderStore((state) => state.rows);
  // The graph is this shot's: its output and take nodes, and what changed
  // since, come from the takes this shot started or was opened from.
  const draftTakes = useSessionStore((state) => state.draftTakes);
  const listedAt = useRenderStore((state) => state.listedAt);
  const shotRows = useMemo(() => rows.filter((row) => draftTakes.includes(row.operation_id)), [rows, draftTakes]);
  const pruned = useRenderStore((state) => state.pruned);
  const cancelRender = useRenderStore((state) => state.cancel);
  const refinerActive = useRefinerStore((state) => state.operationId !== null || state.error !== null);
  const refinementId = useRefinerStore((state) => state.operationId);
  const cancelTake = (operationId: string): void => {
    cancelRender(operationId).catch((error: unknown) => {
      warn(error instanceof Error ? error.message : 'the cancel was refused');
    });
  };
  // Refine from the graph as from compose; a refusal that needs the clip's
  // length opens the length editor on the model node.
  const refinePrompt = (): void => {
    if (actions.refine() === 'length') {
      setEditing({ node: 'model', field: 'length' });
    }
  };
  const openRender = useSessionStore((state) => state.openRender);
  const moved = useGraphStore((state) => state.positions);
  const selected = useGraphStore((state) => state.selected);
  const collapsed = useGraphStore((state) => state.collapsed);
  const viewport = useGraphStore((state) => state.viewport);
  const setViewport = useGraphStore((state) => state.setViewport);
  const move = useGraphStore((state) => state.move);
  const tidy = useGraphStore((state) => state.tidy);
  const frame = useRef<HTMLDivElement>(null);
  const canUndo = useHistoryStore((state) => state.past.length > 0);
  const canRedo = useHistoryStore((state) => state.future.length > 0);
  const undo = useHistoryStore((state) => state.undo);
  const redo = useHistoryStore((state) => state.redo);
  const select = useGraphStore((state) => state.select);
  const toggleCollapsed = useGraphStore((state) => state.toggleCollapsed);
  const expanded = useGraphStore((state) => state.expanded);
  const toggleExpanded = useGraphStore((state) => state.toggleExpanded);
  const actions = useComposeActions();
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const closeEditor = useCallback(() => {
    setEditing(null);
  }, []);
  // What the last plan changed, shown amber on the model node for a moment.
  const [lastRipple, setRipple] = useState<{ labels: string[]; estimate: string | null; plan: RenderPlan | null }>({ labels: [], estimate: null, plan: null });
  const lastPlan = useRef<RenderPlan | null>(null);

  // The advertised shortcuts are heard wherever focus is while the graph is
  // shown, including the top bar it was opened from: Command Enter renders
  // the reviewed plan, Command K opens the model picker, Command Z and
  // Command Shift Z step the shot back and forward (a text field keeps its
  // own), Escape clears the selection.
  const canRender = actions.canRender;
  const render = actions.render;
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        // Escape closes the model picker as well as clearing the selection.
        select(null);
        setPicking(false);
        return;
      }
      // Command on a Mac, Control elsewhere.
      if (!event.metaKey && !event.ctrlKey) {
        return;
      }
      // Only a writing field has an undo of its own; a radio or a slider
      // that keeps the focus after an edit does not, so Command Z reaches
      // the shot's history from there.
      const typing = event.target instanceof HTMLTextAreaElement || (event.target instanceof HTMLInputElement && WRITING_INPUTS.has(event.target.type)) || (event.target instanceof HTMLElement && event.target.isContentEditable);
      if (event.key.toLowerCase() === 'z' && !typing) {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }
      if (event.key === 'Enter' && canRender) {
        event.preventDefault();
        void render();
      } else if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPicking((open) => !open);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [canRender, render, select, undo, redo]);
  const client = getClient();

  const plan = composer.plan;
  const card = composer.model ?? report?.default_model ?? null;
  const engine = report?.engines?.find((candidate) => candidate.model === card);
  const ltx = isLtxCard(card, report);
  const host = selectedHost(report, composer.model, plan);
  const { prompt, mode, seconds, aspect, size, canvas, steps, seed, seedLocked, model, audio, takes, references, quality: preset, lora, loraStrength, sampler, scheduler, videoShift, audioShift, referenceFidelity, followKind, workflow } = composer;
  const revision = composer.revision;
  const planning = composer.planning;
  const review = composer.review;
  // An edit on the graph plans again by itself once the operator pauses, so
  // the ripple of a change is seen without a click; the same document edited
  // in compose keeps its Plan button, and a shot opened here unplanned waits
  // for its first edit or the Plan button too.
  const overLong = promptLength(prompt) > PROMPT_MAX_CHARS;
  const openedAt = useRef(revision);
  // Each revision is planned once by itself: a refusal (frames mode without
  // its frames, the API away) waits for the next edit or the Plan button
  // rather than asking again every pause.
  const attempted = useRef(revision);
  // The revision a review under way began on; an edit made while it runs
  // is a newer revision the review does not cover.
  const reviewing = useRef<number | null>(null);
  useEffect(() => {
    if (planning) {
      // A review under way, from the Plan button or from here, is the
      // attempt of the revision it started on: that refusal is not asked
      // about again, while a revision edited under it still gets its turn.
      if (reviewing.current === null) {
        reviewing.current = revision;
        attempted.current = revision;
      }
      return;
    }
    reviewing.current = null;
    if (revision === openedAt.current || revision === attempted.current || prompt.trim().length === 0 || overLong || plan !== null) {
      return;
    }
    const timer = setTimeout(() => {
      attempted.current = revision;
      void review();
    }, timing.replanMs);
    return () => {
      clearTimeout(timer);
    };
  }, [revision, prompt, overLong, plan, planning, review]);
  useEffect(() => {
    if (plan === null) {
      // The last plan stays, so the next plan's ripple is measured from it.
      return;
    }
    const previous = lastPlan.current;
    lastPlan.current = plan;
    if (previous === null || previous.plan_digest === plan.plan_digest) {
      return;
    }
    const moved = { ...planRipple(previous, plan), plan };
    // A plan that moved nothing still ends the last ripple: the effect's
    // cleanup cancelled the timer that would have.
    setRipple(moved);
    if (moved.labels.length === 0 && moved.estimate === null) {
      return;
    }
    const timer = setTimeout(() => {
      setRipple({ labels: [], estimate: null, plan: null });
    }, timing.rippleMs);
    return () => {
      clearTimeout(timer);
    };
  }, [plan]);
  // A ripple belongs to the plan it was measured for. An edit, a refusal or
  // a render that clears the plan ends it at once, timer or not, and a
  // plan that arrives afterwards with the same digest does not revive it.
  const ripple: { labels: string[]; estimate: string | null } = plan !== null && lastRipple.plan === plan ? lastRipple : { labels: [], estimate: null };
  const bounds = engine?.min_seconds != null && engine.max_seconds != null ? [engine.min_seconds, engine.max_seconds] as const : report?.clip_seconds ?? null;
  // The presets of the shot's card (the plan's, else the one the shot
  // pinned, else the default) and the engine tier unfolded from them.
  const quality = qualityModel(composer, report, plan, stepsWord(composer.steps, plan));
  const libraryAssets = useAssetsStore((state) => state.assets);
  const follow = followModel(composer, report, libraryAssets, plan);
  const graph = useMemo(
    () =>
      shotGraph({
        shot: { prompt, mode, seconds, aspect, size, canvas, steps, seed, seedLocked, model, audio, takes, references, quality: preset, lora, loraStrength, sampler, scheduler, videoShift, audioShift, referenceFidelity, followKind, workflow },
        plan,
        report,
        refiner,
        rows: shotRows,
        host,
        media: client.media,
        pruned,
      }),
    [prompt, mode, seconds, aspect, size, canvas, steps, seed, seedLocked, model, audio, takes, references, preset, lora, loraStrength, sampler, scheduler, videoShift, audioShift, referenceFidelity, followKind, workflow, plan, report, refiner, shotRows, host, client.media, pruned],
  );
  const positions = useMemo(() => placed(graph.nodes, moved), [graph.nodes, moved]);
  // Built after the memoized graph: its asset URLs close over the client the memo reads.
  const region = regionModel(composer, report, plan, (sha256) => client.media.asset(sha256));
  const setCounts = useGraphStore((state) => state.setCounts);
  useEffect(() => {
    setCounts({ nodes: graph.nodes.length, wires: graph.wires.length });
  }, [graph.nodes.length, graph.wires.length, setCounts]);
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const centre = (end: { node: string; port: string }): [number, number] | null => {
    const node = byId.get(end.node);
    const position = positions[end.node];
    const port = node?.ports.find((candidate) => candidate.id === end.port);
    return node === undefined || position === undefined || port === undefined ? null : portCentre(position, node.width, port, collapsed.includes(end.node));
  };
  const refining = graph.nodes.some((node) => node.kind === 'guide' && node.refining);
  // The frame's size, so what hangs off a node (an editor, the picker) can
  // be placed inside it; the design's artboard until it has been measured.
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>(FALLBACK_FRAME);
  useEffect(() => {
    const host = frame.current;
    if (host === null || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() => {
      const width = Math.round(host.clientWidth);
      const height = Math.round(host.clientHeight);
      if (width > 0 && height > 0) {
        // A first measurement always replaces the artboard, even at its size,
        // so the fit above can tell a measured frame from the fallback.
        setFrameSize((previous) => (previous !== FALLBACK_FRAME && previous.width === width && previous.height === height ? previous : { width, height }));
      }
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
    };
  }, []);
  // Each node's rendered height in canvas units, so fitting and anchoring
  // see an unfolded chain or a long reference list as tall as it is. The
  // observer reports layout sizes, which the view's scale does not touch.
  const [heights, setHeights] = useState<Record<string, number>>({});
  const nodeIds = graph.nodes.map((node) => node.id).join(' ');
  useEffect(() => {
    const host = frame.current;
    if (host === null || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      setHeights((previous) => {
        let next = previous;
        for (const entry of entries) {
          const id = entry.target instanceof HTMLElement ? entry.target.dataset['testid']?.slice('node-'.length) : undefined;
          if (id === undefined || !(entry.target instanceof HTMLElement)) {
            continue;
          }
          const height = Math.round(entry.target.offsetHeight);
          if (height > 0 && next[id] !== height) {
            next = { ...next, [id]: height };
          }
        }
        return next;
      });
    });
    for (const element of host.querySelectorAll('[data-testid^="node-"]')) {
      observer.observe(element);
    }
    return () => {
      observer.disconnect();
    };
  }, [nodeIds]);
  const modelPosition = positions.model ?? { x: 700, y: 120 };
  // Where the model node stands in the frame, for hanging the picker off it.
  const modelTop = modelPosition.y * viewport.zoom + viewport.y;
  const modelBottom = (modelPosition.y + (heights.model ?? 250)) * viewport.zoom + viewport.y;
  const pickerPlacement = frameSize.height - (modelBottom + 12) < EDITOR_ROOM && modelTop - 12 > frameSize.height - (modelBottom + 12) ? 'above' : 'below';
  /** Fit every node into the frame: the zoom that holds the extent, the view centred on it. */
  const fit = (): void => {
    const view = fittedView(extent(graph.nodes, positions, heights), frameSize);
    if (view !== null) {
      setViewport(view);
    }
  };
  // A graph opened in the view nobody has moved yet is fitted once, when
  // the frame and every node have been measured, if any node would start
  // off-screen; a view the operator has panned or zoomed is left alone.
  const fittedOnce = useRef(false);
  useEffect(() => {
    // A restored draft's takes arrive with the first listing; the fit waits
    // for them, so their nodes are fitted too.
    if (fittedOnce.current || frameSize === FALLBACK_FRAME || (listedAt === null && draftTakes.length > 0) || graph.nodes.some((node) => heights[node.id] === undefined)) {
      return;
    }
    fittedOnce.current = true;
    const untouched = viewport.x === 0 && viewport.y === 0 && viewport.zoom === 1;
    const box = extent(graph.nodes, positions, heights);
    const view = untouched && outsideFrame(box, viewport, frameSize) ? fittedView(box, frameSize) : null;
    if (view !== null) {
      setViewport(view);
    }
  }, [graph.nodes, positions, heights, frameSize, viewport, setViewport, listedAt, draftTakes.length]);
  const models = (report?.video_models ?? []).map((id) => {
    const resident = (report?.lanes ?? []).filter((lane) => lane.placed_models?.includes(id)).map((lane) => lane.node);
    return {
      id,
      name: modelWord(id, report),
      variant: report?.engines?.find((candidate) => candidate.model === id)?.transformer_variant ?? undefined,
      desc: resident.length > 0 ? `resident on ${resident.join(', ')}` : 'not placed on a video engine',
      right: resident.length > 0 ? 'ready' : 'no host',
      action: resident.length > 0 ? ('resident' as const) : ('none' as const),
    };
  });

  const body = (node: GraphNode) => {
    switch (node.kind) {
      case 'sources':
        return (
          <>
            <SourceList aria-label="Sources">
              {node.references.map((reference, index) => (
                <SourceRowFrame key={`${reference.sha256}-${String(index)}`}>
                  <NodeAssetRow name={reference.label} tag={reference.tag} role={reference.role} thumbnail={reference.thumbnail} />
                  <Remove
                    type="button"
                    aria-label={`Remove ${reference.label}`}
                    onClick={() => {
                      composer.removeReference(index);
                    }}
                  >
                    ×
                  </Remove>
                </SourceRowFrame>
              ))}
            </SourceList>
            <AddSource
              type="button"
              onClick={() => {
                setEditing((open) => (open?.node === 'sources' ? null : { node: 'sources', field: 'reference' }));
              }}
            >
              + reference
            </AddSource>
          </>
        );
      case 'intent':
        return (
          <Body
            type="button"
            aria-label="Edit prompt"
            onClick={() => {
              setEditing((open) => (open?.node === 'intent' ? null : { node: 'intent', field: 'prompt' }));
            }}
          >
            {node.prompt.trim().length === 0 ? 'nothing written yet' : excerpt(node.prompt)}
          </Body>
        );
      case 'guide':
        return (
          <>
            <Rows>
              <div>
                <span>model</span>
                <Mono>{node.model}</Mono>
              </div>
              <div>
                <span>guide</span>
                <Mono>{node.guide}</Mono>
              </div>
            </Rows>
            {node.refining && <ProgressBar indeterminate height={3} aria-label="Refining" />}
            {refinerActive ? (
              <GuideAction
                type="button"
                onClick={() => {
                  setEditing((open) => (open?.node === 'guide' ? null : { node: 'guide', field: 'review' }));
                }}
              >
                {node.refining ? 'follow the rewrite' : 'review the rewrite'}
              </GuideAction>
            ) : (
              <GuideAction type="button" disabled={!actions.canRefine} onClick={refinePrompt}>
                refine with the guide
              </GuideAction>
            )}
          </>
        );
      case 'model':
        return (
          <>
            <Summary
              type="button"
              aria-expanded={picking}
              onClick={() => {
                setPicking((open) => !open);
              }}
            >
              <Abbr aria-hidden>{ltx ? 'LTX' : MODEL_ABBR}</Abbr>
              <Name>{node.name}</Name>
              <Mono>
                {node.mode} · {node.host ?? 'no host'}
              </Mono>
            </Summary>
            <Rows>
              <FactGrid
                size="sm"
                data-testid="model-facts"
                items={node.facts.map((fact) => ({
                  label: fact.label,
                  value: (
                    <FactButton
                      type="button"
                      $changed={ripple.labels.includes(fact.label)}
                      aria-label={`Edit ${fact.label}`}
                      onClick={() => {
                        const field = FIELD_OF[fact.label];
                        if (field !== undefined) {
                          setEditing((open) => (open?.node === 'model' && open.field === field ? null : { node: 'model', field }));
                        }
                      }}
                    >
                      {fact.value}
                    </FactButton>
                  ),
                }))}
              />
            </Rows>
            <Unfold
              type="button"
              aria-expanded={expanded.includes(node.id)}
              aria-controls="engine-chain"
              onClick={() => {
                toggleExpanded(node.id);
              }}
            >
              <span>engine chain</span>
              <span aria-hidden>{expanded.includes(node.id) ? '▾' : '▸'}</span>
            </Unfold>
            {expanded.includes(node.id) && (
              <Chain id="engine-chain" aria-label="Engine chain">
                {node.chain.map((stage) => (
                  <Fragment key={stage.id}>
                    <dt>{stage.name}</dt>
                    <dd>{stage.value}</dd>
                  </Fragment>
                ))}
              </Chain>
            )}
            {plan !== null && ((plan.warnings ?? []).length > 0 || (plan.license_notice !== undefined && plan.license_notice !== null)) && (
              // What the plan says about the shot, as compose's plan card says
              // it: what changed on the way and the licence the model carries.
              <Notes aria-label="Plan notes">
                {(plan.warnings ?? []).map((line) => (
                  <Warning key={line}>{line}</Warning>
                ))}
                {plan.license_notice !== undefined && plan.license_notice !== null && <Notice>{plan.license_notice}</Notice>}
              </Notes>
            )}
          </>
        );
      case 'take':
        return (
          <>
            <Still
              type="button"
              aria-label={`Open take ${String(node.index)}`}
              $url={node.thumbnail}
              // Red only for a failure; a cancelled take is quiet.
              $failed={node.state === 'error'}
              onClick={() => {
                openRender(node.operationId);
              }}
            >
              {node.running ? 'rendering' : node.live ? node.status : node.failed ? node.status : undefined}
            </Still>
            {node.live && (
              <CancelTake
                type="button"
                aria-label={`Cancel take ${String(node.index)}`}
                onClick={() => {
                  cancelTake(node.operationId);
                }}
              >
                Cancel
              </CancelTake>
            )}
          </>
        );
      case 'output': {
        const take = node.take;
        return (
          <>
          <Output
            type="button"
            aria-label={take === null ? 'No take yet' : 'Open take'}
            disabled={take === null}
            $url={take?.thumbnail}
            $failed={take?.failed === true && !take.quiet}
            onClick={() => {
              if (take !== null) {
                openRender(take.operationId);
              }
            }}
          >
            {node.take === null
              ? 'awaiting render'
              : node.take.running
                ? `rendering${node.take.progress === null ? '' : ` · ${String(Math.round(node.take.progress * 100))}%`}`
                : node.take.live
                  ? node.take.state
                  : node.take.failed
                  ? node.take.quiet
                    ? node.take.error
                    : 'failed · open for the reason'
                  : undefined}
          </Output>
          {take !== null && take.live && (
            <CancelTake
              type="button"
              aria-label="Cancel the take"
              onClick={() => {
                cancelTake(take.operationId);
              }}
            >
              Cancel
            </CancelTake>
          )}
          </>
        );
      }
    }
  };

  // The header selects, drags and folds and nothing else, so a double-click
  // to fold never navigates away on its first click: the intent's text opens
  // the writing surface and the output's still opens its take.

  return (
    <Root>
      <CanvasFrame ref={frame}>
        <NodeCanvas
          width="100%"
          height="100%"
          toolbar
          legend
          summary={`${String(graph.nodes.length)} nodes · ${String(graph.wires.length)} wires`}
          zoom={Math.round(viewport.zoom * 100)}
          onZoom={() => {
            setViewport({ x: 0, y: 0, zoom: 1 });
          }}
          onFit={fit}
          onTidy={() => {
            tidy();
            setViewport({ x: 0, y: 0, zoom: 1 });
          }}
          onUndo={undo}
          onRedo={redo}
          canUndo={canUndo}
          canRedo={canRedo}
          viewport={viewport}
          onViewport={setViewport}
          onBackgroundClick={() => {
            select(null);
          }}
          wires={
            <>
              {graph.wires.map((wire) => {
                const from = centre(wire.from);
                const to = centre(wire.to);
                return from === null || to === null ? null : <Wire key={wire.id} from={from} to={to} type={wire.type} flowing={wire.flowing} state={wire.state} data-testid={`wire-${wire.id}`} />;
              })}
            </>
          }
        >
          {graph.nodes.map((node) => {
            const position = positions[node.id] ?? { x: 80, y: 90 };
            return (
              <NodeCard
                key={node.id}
                kind={node.heading}
                // A folded model node keeps the model's name in its header: the
                // licence asks for the name where the model is shown; a take
                // carries its number.
                title={node.kind === 'model' && collapsed.includes(node.id) ? node.name : node.title}
                meta={node.meta}
                x={position.x}
                y={position.y}
                width={node.width}
                state={node.state}
                selected={selected === node.id}
                collapsed={collapsed.includes(node.id)}
                footer={node.kind === 'model' && ripple.estimate !== null ? ripple.estimate : node.footer}
                onSelect={() => {
                  select(node.id);
                }}
                onMove={(next) => {
                  move(node.id, next);
                }}
                onToggleCollapse={() => {
                  toggleCollapsed(node.id);
                }}
                scale={viewport.zoom}
                data-testid={`node-${node.id}`}
                ports={node.ports.map((port) => (
                  <Port key={port.id} type={port.type} side={port.side} top={collapsed.includes(node.id) ? COLLAPSED_PORT_TOP : port.top} label={collapsed.includes(node.id) ? undefined : port.label} aria-label={port.name} />
                ))}
              >
                {body(node)}
              </NodeCard>
            );
          })}
        </NodeCanvas>
        {editing !== null && (() => {
          const anchor = positions[editing.node] ?? { x: 80, y: 90 };
          // The editor hangs just under the node as rendered (the layout's
          // budget stands in until the node has been measured), or above it
          // when the frame has no room beneath and has room above.
          const height = heights[editing.node] ?? { model: 250, intent: 150, sources: 180, guide: 150 }[editing.node];
          const top = anchor.y * viewport.zoom + viewport.y;
          const bottom = (anchor.y + height) * viewport.zoom + viewport.y;
          const left = anchor.x * viewport.zoom + viewport.x;
          // The quality, follows and region editors are tall; squeezed into a
          // short gap under the model node they would scroll their first rows
          // out of sight, so they open beside it instead.
          const tall = editing.node === 'model' && (editing.field === 'quality' || editing.field === 'follow' || editing.field === 'region');
          const { x, y, placement } = editorPlace({
            left,
            top,
            right: left + NODE_WIDTHS[editing.node] * viewport.zoom,
            bottom,
            frameWidth: frameSize.width,
            frameHeight: frameSize.height,
            width: tall ? 420 : 320,
            tall,
          });
          if (editing.node === 'intent') {
            return (
              <NodeEditor
                title="PROMPT"
                x={x}
                y={y}
                width={440}
                placement={placement}
                within={frameSize.width}
                onClose={closeEditor}
              >
                <PromptSurface value={composer.prompt} onChange={composer.setPrompt} maxChars={PROMPT_MAX_CHARS} countChars={promptLength} minHeight={96} aria-label="Prompt" />
                {composer.prompt.trim().length === 0 && (
                  // An empty shot offers the same starts the simple form's
                  // welcome does, so nobody leaves the graph to begin.
                  <Starts role="group" aria-label="Starts">
                    <StartsLabel>or start from</StartsLabel>
                    {TRY_SHOTS.map((shot) => (
                      <Start
                        key={shot.title}
                        type="button"
                        onClick={() => {
                          composer.setPrompt(shot.title);
                        }}
                      >
                        {shot.title}
                        <span>{shot.body}</span>
                      </Start>
                    ))}
                  </Starts>
                )}
              </NodeEditor>
            );
          }
          if (editing.node === 'guide') {
            return (
              <NodeEditor title="REFINE" x={x} y={y} width={520} placement={placement} within={frameSize.width} onClose={closeEditor}>
                {/* Keyed by the refinement: a review's per-section decisions
                    belong to one rewrite and must not carry into the next. */}
                <RefineReview
                  key={refinementId ?? 'none'}
                  onUse={(text) => {
                    composer.setPrompt(text);
                    closeEditor();
                  }}
                  onDismiss={closeEditor}
                />
              </NodeEditor>
            );
          }
          if (editing.node === 'sources') {
            return (
              <NodeEditor title="REFERENCE" x={x} y={y} width={360} placement={placement} within={frameSize.width} onClose={closeEditor}>
                <ReferencePicker
                  ltx={ltx}
                  sourceAudio={engine?.audio_conditioning === true}
                  onAttach={(role, sha256, at) => {
                    const named = referenceLabel(sha256, useAssetsStore.getState().assets);
                    const asset = useAssetsStore.getState().assets.find((candidate) => candidate.sha256 === sha256);
                    if (ltx && role === 'reference' && asset !== undefined) {
                      // Sound on an LTX shot is source audio, as in Simple.
                      attachSourceAudio(asset);
                    } else {
                      composer.addReference({ role, sha256, label: named.label, kind: named.kind, ...(at === undefined ? {} : { at }) });
                    }
                    closeEditor();
                  }}
                  onClose={closeEditor}
                />
              </NodeEditor>
            );
          }
          const titles = { mode: 'MODE', length: 'LENGTH', frame: 'FRAME', quality: 'QUALITY', follow: 'FOLLOWS', region: 'REGION', seed: 'SEED', audio: 'AUDIO', takes: 'TAKES' } as const;
          return (
            <NodeEditor title={titles[editing.field]} x={x} y={y} width={editing.field === 'quality' || editing.field === 'follow' || editing.field === 'region' ? 420 : 320} placement={placement} within={frameSize.width} onClose={closeEditor}>
              {editing.field === 'mode' && (
                <SegmentedControl
                  options={MODES}
                  value={composer.mode}
                  onChange={(next: Mode) => {
                    composer.setMode(next);
                  }}
                  aria-label="Mode"
                />
              )}
              {editing.field === 'length' && <LengthSlider value={composer.seconds ?? engine?.default_seconds ?? bounds?.[0] ?? 4} min={bounds?.[0] ?? 1} max={bounds?.[1] ?? 60} fps={engine?.fps ?? 24} grid={{ multiple: engine?.frame_grid_multiple ?? 17, offset: engine?.frame_grid_offset ?? 5 }} onChange={composer.setSeconds} />}
              {editing.field === 'frame' && <FramePicker value={composer.presetAspect()} onChange={composer.setAspect} />}
              {editing.field === 'quality' &&
                (ltx ? engine !== undefined && <LtxControls aspect={composer.aspect} seconds={composer.seconds} assetUrl={(digest) => client.media.asset(digest).toString()} engine={engine} mode={composer.workflow.audio_conditioning != null || composer.workflow.editing != null || composer.workflow.inpainting != null ? 'ref2va' : plan?.mode ?? (composer.mode === 'auto' ? composer.references.some((reference) => reference.role === 'first_frame' || reference.role === 'last_frame' || reference.role === 'keyframe') ? 'fl2va' : 't2va' : composer.mode)}
                  value={composer.workflow} onChange={composer.setWorkflow} steps={composer.steps} onSteps={composer.setSteps} size={composer.size} onSize={composer.setSize} assets={libraryAssets} references={composer.references} onSource={composer.setWorkflowSource} /> : quality.editor !== null ? <QualityEditor {...quality.editor} /> : <StepsControl value={composer.steps ?? 4} onChange={composer.setSteps} />)}
              {editing.field === 'follow' && follow.editor !== null && <FollowEditor {...follow.editor} />}
              {editing.field === 'region' && region.editor !== null && (
                <RegionEditor
                  {...region.editor}
                  onStop={() => {
                    // The fact leaves the model node with the region, so its editor closes too.
                    region.editor?.onStop();
                    closeEditor();
                  }}
                />
              )}
              {editing.field === 'seed' && <SeedControl value={composer.seed ?? 'auto'} locked={composer.seedLocked} onNew={composer.newSeed} onLock={composer.toggleSeedLock} onSet={composer.setSeed} />}
              {editing.field === 'audio' && <Toggle on={composer.audio} onChange={composer.setAudio} label="Generate audio" />}
              {editing.field === 'takes' && <TakesControl value={composer.takes} onChange={composer.setTakes} />}
            </NodeEditor>
          );
        })()}
        {picking && (
          <Picker
            $x={Math.max(12, Math.min(modelPosition.x * viewport.zoom + viewport.x, frameSize.width - PICKER_WIDTH - 12))}
            $y={pickerPlacement === 'above' ? modelTop - 12 : modelBottom + 12}
            $above={pickerPlacement === 'above'}
          >
            <ModelPicker
              models={models}
              value={composer.model ?? report?.default_model ?? undefined}
              shortcut={`${MODIFIER}K`}
              autoFocus
              onPick={(id) => {
                // The child's default is left to the child, so a later default
                // change is followed; any other choice is pinned on the shot.
                composer.setModel(id === report?.default_model ? null : id);
                setPicking(false);
              }}
            />
          </Picker>
        )}
      </CanvasFrame>
      <Bar>
        <ComposeBar
          prompt={composer.prompt.trim().length === 0 ? 'nothing written yet' : composer.prompt}
          facts={[plan?.mode ?? composer.mode, lengthWord(composer.seconds, plan, report, composer.model), frameWord(composer.aspect, composer.size, plan), stepsWithChanges(composer, plan, report), `seed ${seedWord(composer.seed, composer.seedLocked)}`]}
          liveFact={refining ? 'guide running' : undefined}
          diff={requestDiff(composer.request(), shotRows.find((row) => row.input !== undefined && row.input !== null)?.input ?? undefined, report?.default_model ?? null)}
          refusal={actions.refusal}
          actions={
            <>
              {!ltx && <Button variant="secondary" disabled={!actions.canRefine} onClick={refinePrompt}>
                Refine
              </Button>}
              <Button variant="secondary" disabled={!actions.canPlan} onClick={actions.review}>
                Plan
              </Button>
              <Button variant="primary" disabled={!actions.canRender} shortcut={actions.canRender ? `${MODIFIER}↵` : undefined} onClick={() => void actions.render()}>
                Render
              </Button>
            </>
          }
        />
      </Bar>
    </Root>
  );
};
