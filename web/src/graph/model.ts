import type { ReadinessReport, RenderPlan, RenderRequest, RenderResult, Status } from '../api';
import { MODEL_DISPLAY_NAME, modelWord } from '../app/fleet';
import type { RefineResult, RefineRequest } from '../api';
import type { ComposerState } from '../state/composer.types';
import { isActive } from '../state/operations';
import { grouped } from '../state/sweeps';
import { chipKind, decoderWord, estimateWord, frameWord, lengthWord, modeWord, referenceRole, seedWord, stepsWord, takeFailure, takeStatus, thumbOf, workflowWord } from '../screens/Compose/facts';
import { followMeta, followOffered, followWord } from '../screens/Compose/follow';
import { regionWord } from '../screens/Compose/region';
import { changesWord, engineChangeCount } from '../screens/Compose/quality';
import type { ChainStage, GraphNode, GraphWire, OutputTake, ShotGraph, SourceRow, TakeNode } from './model.types';

/** The shot's document as the graph reads it: the composer's data fields. */
export type ShotDocument = Pick<
  ComposerState,
  | 'prompt'
  | 'mode'
  | 'seconds'
  | 'aspect'
  | 'size'
  | 'canvas'
  | 'steps'
  | 'seed'
  | 'seedLocked'
  | 'model'
  | 'audio'
  | 'takes'
  | 'references'
  | 'quality'
  | 'lora'
  | 'loraStrength'
  | 'sampler'
  | 'scheduler'
  | 'videoShift'
  | 'audioShift'
  | 'referenceFidelity'
  | 'followKind'
  | 'workflow'
>;

/**
 * The steps as the slate words them, with the engine changes beside:
 * `4 · fastest · 3 changes`. A shot that changed its sampler or a shift says
 * so on the node, not only in the chain after a plan.
 */
export const stepsWithChanges = (shot: ShotDocument, plan: RenderPlan | null, report: ReadinessReport | null): string => {
  const card = plan?.model ?? shot.model ?? report?.default_model;
  const engine = report?.engines?.find((candidate) => candidate.model === card);
  if ((plan?.family ?? engine?.family) === 'ltx-2.5') return (plan?.sampling_stage_steps ?? []).length > 0 ? `${(plan?.sampling_stage_steps ?? []).join(' + ')} steps` : `${String(shot.steps ?? plan?.steps ?? engine?.default_steps ?? 8)} base`;
  const changes = engineChangeCount(shot, report, plan);
  const steps = stepsWord(shot.steps, plan);
  return changes === 0 ? steps : `${steps} · ${changesWord(changes)}`;
};

/** What a refinement in flight or settled looks like to the graph. */
export type RefinerView = Status<RefineRequest, RefineResult> | null;

export interface ShotGraphInput {
  shot: ShotDocument;
  plan: RenderPlan | null;
  report: ReadinessReport | null;
  refiner: RefinerView;
  rows: readonly Status<RenderRequest, RenderResult>[];
  /** The host holding the default card, as readiness names it. */
  host: string | null;
  /** Resolves an asset's thumbnail and a take's still. */
  media: { asset: (sha256: string) => URL; render: (path: string) => URL };
  /** Render jobs whose clips were removed to make room; their takes have no still. */
  pruned: ReadonlySet<string>;
}

/** Node widths from the design: the standard node, the model, the guide, the output. */
export const NODE_WIDTHS = { sources: 220, intent: 220, guide: 260, model: 280, output: 180, take: 180 } as const;

/** How many of a sweep's takes hang off the output; the gallery holds the rest. */
export const MAX_BRANCHES = 8;

/**
 * The engine chain the plan implies, loaders to save, with the values the
 * plan resolved. Skulk builds the real graph from the same plan; this is its
 * shape as a readout, and the values the operator could not otherwise see.
 */
/** The transformer's precision as the card's id names it: `int8`, `bf16`, `fp8`; `card` when it does not say. */
export const modelPrecision = (model: string): string => {
  const found = /(int8|bf16|fp8|fp16|nvfp4)/i.exec(model);
  return found?.[1]?.toLowerCase() ?? 'card';
};

/** One shift as the chain reads it: `6 from the adapter`, or `model default` where nothing set one. */
const shiftReading = (value: number | null | undefined, from: RenderPlan['video_shift_from']): string => {
  if (value === undefined || value === null) {
    return 'model default';
  }
  return `${String(value)} from the ${from === 'request' ? 'shot' : (from ?? 'card')}`;
};

export const engineChain = (shot: ShotDocument, plan: RenderPlan | null): ChainStage[] => {
  if (plan === null) {
    return [{ id: 'plan', name: 'chain', value: 'plan the shot to see it' }];
  }
  if (plan.family === 'ltx-2.5') {
    return [
      { id: 'load', name: 'load', value: 'LTX-2.5 transformer · tuned Gemma encoder · connectors' },
      { id: 'condition', name: 'condition', value: `${modeWord('auto', plan)} · ${String(plan.width)}×${String(plan.height)} · ${String(plan.frames)} fr${plan.duration === 'auto' ? ' maximum' : ''}${plan.audio_conditioning != null ? ' · source audio' : ''}${plan.editing != null ? ` · ${plan.editing.operation === 'retake' ? 'retake a region' : 'extend a clip'}` : ''}${plan.prompt_relay != null ? ` · ${String(plan.prompt_relay.segments.length)} scenes` : ''}${plan.inpainting != null ? ` · source placed at ${String(plan.inpainting.left ?? 0)}, ${String(plan.inpainting.top ?? 0)} px` : ''}${plan.union_control != null ? ` · ${plan.union_control.guide ?? 'pose'} guide` : ''}${plan.motion_tracks != null ? ' · motion paths' : ''}${(plan.temporal_upscalings ?? 0) > 0 ? ' · double frame rate' : ''}` },
      { id: 'sample', name: 'sample', value: `${workflowWord(plan.pipeline)} · ${(plan.sampling_stage_steps ?? []).length > 0 ? `${(plan.sampling_stage_steps ?? []).join(' + ')} steps` : `${String(plan.steps)} base steps`} · seed ${plan.seed === null ? 'auto' : String(plan.seed)}` },
      { id: 'decode', name: 'decode', value: `${decoderWord(plan.decoder)} · audio decoder` },
      { id: 'save', name: 'save', value: `mp4 · h264 · ${String(plan.fps)} fps${plan.audio ? ' · aac' : ''}` },
    ];
  }
  // Frames condition the image-to-video path itself; only timed keyframes
  // become guide stages, and references feed the reference path.
  const first = shot.references.some((reference) => reference.role === 'first_frame');
  const last = shot.references.some((reference) => reference.role === 'last_frame');
  const frames = first && last ? ' · start and end frames' : first ? ' · start frame' : last ? ' · end frame' : '';
  const guides = shot.references.filter((reference) => reference.role === 'keyframe').length;
  const refs = shot.references.filter((reference) => reference.role === 'reference').length;
  return [
    { id: 'load', name: 'load', value: `UNET ${modelPrecision(plan.model)} · CLIP minimax · VAE video${plan.audio ? ' · VAE audio' : ''}` },
    { id: 'adapter', name: 'adapter', value: plan.adapter === null ? 'none · full schedule' : `${plan.adapter} · strength ${plan.adapter_strength === undefined || plan.adapter_strength === null ? 'card' : String(plan.adapter_strength)}` },
    {
      id: 'shift',
      name: 'sigma shift',
      // A plan from before the shifts were resolved says only where they came from.
      value:
        plan.video_shift_from === undefined
          ? plan.adapter === null
            ? 'video and audio from the card'
            : 'video and audio from the adapter'
          : `video ${shiftReading(plan.video_shift, plan.video_shift_from)} · audio ${shiftReading(plan.audio_shift, plan.audio_shift_from)}`,
    },
    ...(plan.control_kind === undefined || plan.control_kind === null
      ? []
      : [{ id: 'follow', name: 'follows', value: `${plan.control_kind} from the clip · ${followMeta(plan)}` }]),
    // A mask regenerates its white over the take behind it; the plan carries
    // the ControlNet's settings beside it as it does beside a followed clip.
    ...(shot.references.some((reference) => reference.role === 'mask') && plan.control_start !== undefined && plan.control_start !== null
      ? [{ id: 'region', name: 'regenerates', value: `the painted region · ${followMeta(plan)}` }]
      : []),
    {
      id: 'condition',
      name: 'condition',
      value: `${plan.mode} · ${String(plan.width)}×${String(plan.height)} · ${String(plan.frames)} fr${frames}${guides > 0 ? ` · ${String(guides)} guide${guides === 1 ? '' : 's'}` : ''}${refs > 0 ? ` · ${String(refs)} ref${refs === 1 ? '' : 's'}` : ''}${plan.reference_fidelity === undefined || plan.reference_fidelity === null ? '' : ` · sized ${plan.reference_fidelity}`}`,
    },
    { id: 'sample', name: 'sample', value: `${plan.sampler ?? 'res_multistep'} · ${plan.scheduler ?? 'simple'} · ${String(plan.steps)} steps · seed ${plan.seed === null ? 'auto' : String(plan.seed)}` },
    { id: 'decode', name: 'decode', value: plan.audio ? 'video VAE · audio VAE' : 'video VAE' },
    { id: 'save', name: 'save', value: `mp4 · h264 · ${String(plan.fps)} fps${plan.audio ? ' · aac' : ''}` },
  ];
};

/** The prompt cut to one node's worth. */
export const excerpt = (prompt: string): string => (prompt.length > 220 ? `${prompt.slice(0, 217)}…` : prompt);

const wordCount = (prompt: string): number => (prompt.trim().length === 0 ? 0 : prompt.trim().split(/\s+/).length);

const tagOf = (kind: SourceRow['tag'] | 'image' | 'audio' | 'clip' | 'data'): SourceRow['tag'] => (kind === 'image' ? 'IMG' : kind === 'audio' ? 'AUD' : kind === 'clip' ? 'CLIP' : kind === 'data' ? 'PATH' : kind);

/** The take the output shows: the one in flight, else the newest settled one. */
export const outputTake = (rows: readonly Status<RenderRequest, RenderResult>[], media: ShotGraphInput['media'], pruned: ReadonlySet<string>): OutputTake | null => {
  // The take rendering now comes before the ones queued behind it in a sweep.
  const inFlight = rows.find((row) => row.state === 'running') ?? rows.find(isActive);
  // The newest settled take is shown whatever its end, so a failure after a
  // success is not hidden behind the older clip.
  const settled = rows.find((row) => !isActive(row));
  const row = inFlight ?? settled;
  if (row === undefined) {
    return null;
  }
  // A take whose clip was removed has nothing to show; it says so quietly.
  const failed = inFlight === undefined && takeStatus(row, pruned) !== 'succeeded';
  return {
    operationId: row.operation_id,
    live: inFlight !== undefined,
    running: inFlight?.state === 'running',
    progress: inFlight?.progress ?? null,
    stage: inFlight?.stage ?? null,
    failed,
    // Only a failure is drawn as an error; a cancelled take, or one that may
    // not have started, says so quietly.
    quiet: failed && takeStatus(row, pruned) !== 'failed',
    state: row.state,
    error: failed ? takeFailure(row, pruned) : null,
    thumbnail: inFlight === undefined && !failed ? thumbOf(row, media, pruned) : undefined,
  };
};

/**
 * The shot as a typed chain. Pure: the same inputs draw the same graph, so
 * the screen, its tests and its stories share one derivation.
 */
export const shotGraph = ({ shot, plan, report, refiner, rows, host, media, pruned }: ShotGraphInput): ShotGraph => {
  const card = shot.model ?? report?.default_model ?? null;
  const engine = report?.engines?.find((candidate) => candidate.model === card);
  const ltx = (plan?.family ?? engine?.family) === 'ltx-2.5';
  const references: SourceRow[] = shot.references.map((reference) => ({
    sha256: reference.sha256,
    label: reference.label,
    tag: tagOf(chipKind(reference.kind)),
    role: referenceRole(reference, ltx),
    thumbnail: reference.kind === 'image' ? media.asset(reference.sha256).toString() : undefined,
  }));
  const refining = refiner !== null && (refiner.state === 'queued' || refiner.state === 'running');
  // A refinement that ended without a rewrite is shown with its end, not as never run.
  const refineFailed = refiner !== null && !refining && refiner.state !== 'succeeded';
  const take = outputTake(rows, media, pruned);
  const active = rows.filter(isActive).length;
  const words = wordCount(shot.prompt);
  // The newest sweep hangs off the output as branches, one take each; a
  // single take rendered since does not hide it.
  const newest = grouped(rows).find((group) => group.kind === 'batch');
  const members = newest?.kind === 'batch' ? newest.members.slice(0, MAX_BRANCHES) : [];
  const branches: TakeNode[] = members.map((member, index) => {
    const live = isActive(member);
    const running = member.state === 'running';
    const status = takeStatus(member, pruned);
    const failed = !live && status !== 'succeeded';
    const seconds = member.result?.seconds;
    return {
      id: `take-${member.operation_id}`,
      kind: 'take',
      heading: 'TAKE',
      title: String(index + 1).padStart(2, '0'),
      meta: seconds === undefined ? undefined : `${seconds.toFixed(2)} s`,
      state: running ? 'running' : failed && status === 'failed' ? 'error' : 'default',
      width: NODE_WIDTHS.take,
      rank: 4,
      operationId: member.operation_id,
      index: index + 1,
      seed: member.input?.seed ?? null,
      status: failed ? takeFailure(member, pruned) : status,
      live,
      running,
      failed,
      thumbnail: !live && !failed ? thumbOf(member, media, pruned) : undefined,
      length: seconds === undefined ? null : `${seconds.toFixed(2)} s`,
      footer: `seed ${member.input?.seed === undefined || member.input.seed === null ? 'auto' : String(member.input.seed)} · ${running ? (member.stage ?? 'rendering') : failed ? takeFailure(member, pruned) : status}`,
      ports: [{ id: 'in', type: 'media', side: 'left', top: 52, name: `Take ${String(index + 1)} in` }],
    };
  });
  const nodes: GraphNode[] = [
    {
      id: 'sources',
      kind: 'sources',
      heading: 'SOURCES',
      meta: String(references.length),
      state: 'default',
      width: NODE_WIDTHS.sources,
      rank: 0,
      references,
      ports: [{ id: 'out', type: 'media', side: 'right', top: 54, name: 'Sources out' }],
    },
    {
      id: 'intent',
      kind: 'intent',
      heading: 'INTENT',
      state: 'default',
      width: NODE_WIDTHS.intent,
      rank: 0,
      prompt: shot.prompt,
      words,
      structured: /^[a-z][a-z0-9_]*:/m.test(shot.prompt),
      footer: `${String(words)} words · ${/^[a-z][a-z0-9_]*:/m.test(shot.prompt) ? 'structured' : 'plain intent'}`,
      ports: [{ id: 'out', type: 'prompt', side: 'right', top: 94, name: 'Intent out' }],
    },
    {
      id: 'guide',
      kind: 'guide',
      heading: 'GUIDE · REFINE',
      state: refining ? 'running' : refineFailed ? 'error' : 'default',
      width: NODE_WIDTHS.guide,
      rank: 1,
      refining,
      failed: refineFailed,
      model: refiner?.result?.model ?? 'guide model',
      guide: `${refiner?.result?.guide ?? 'base'} · ${MODEL_DISPLAY_NAME} structure`,
      footer: refining
        ? 'rewriting'
        : refineFailed
          ? `${refiner.state}${refiner.error === undefined || refiner.error === null ? '' : ` · ${refiner.error}`}`
          : refiner?.result?.guide !== undefined
            ? `${refiner.result.guide} guide`
            : 'not run',
      ports: [
        { id: 'in', type: 'media', side: 'left', top: 44, name: 'Guide in' },
        { id: 'out', type: 'prompt', side: 'right', top: 44, name: 'Guide out' },
      ],
    },
    {
      id: 'model',
      kind: 'model',
      heading: 'MODEL',
      meta: host === null ? 'not placed' : `resident · ${host}`,
      state: 'default',
      width: NODE_WIDTHS.model,
      rank: 2,
      // The card's own name, as the model menu and the top bar read it.
      name: ltx ? (card === null ? plan?.display_name ?? engine?.display_name ?? 'LTX-2.5' : modelWord(card, report)) : engine?.display_name ?? (shot.model === null ? MODEL_DISPLAY_NAME : modelWord(shot.model)),
      mode: plan?.mode ?? shot.mode,
      host,
      chain: engineChain(shot, plan),
      facts: [
        { label: 'MODE', value: modeWord(shot.mode, plan) },
        { label: 'LENGTH', value: lengthWord(shot.seconds, plan, report, shot.model) },
        { label: 'FRAME', value: frameWord(shot.aspect, shot.size, plan, shot.canvas) },
        { label: ltx ? 'WORKFLOW' : 'STEPS', value: ltx ? workflowWord(plan?.pipeline ?? shot.workflow.pipeline ?? (engine?.motion_tracks === true && !engine.pipelines?.includes('distilled_two_stage') ? 'motion_tracks' : engine?.transformer_variant === 'dev' ? 'dev_two_stage' : 'distilled_two_stage')) : stepsWithChanges(shot, plan, report) },
        // Offered only when the card derives a guide on its host, or the
        // shot already follows a clip it can let go of.
        ...(followOffered(shot, report, plan) ? [{ label: 'FOLLOWS', value: followWord(shot, report, plan) }] : []),
        // Only a shot that regenerates part of a take has a region to read.
        ...(!ltx && shot.references.some((reference) => reference.role === 'mask') ? [{ label: 'REGION', value: regionWord(shot) }] : []),
        // The newer LTX workflows read on the node as they do in Simple.
        ...(ltx && shot.workflow.inpainting != null ? [{ label: 'SOURCE', value: `at ${String(shot.workflow.inpainting.left ?? 0)}, ${String(shot.workflow.inpainting.top ?? 0)} px` }] : []),
        ...(ltx && shot.workflow.union_control != null ? [{ label: 'GUIDE', value: `${shot.workflow.union_control.guide ?? 'pose'} guide` }] : []),
        ...(ltx && shot.workflow.motion_tracks != null ? [{ label: 'MOTION', value: 'motion paths' }] : []),
        ...(ltx && (shot.workflow.temporal_upscalings ?? 0) > 0 ? [{ label: 'MOTION DETAIL', value: 'double frame rate' }] : []),
        { label: 'SEED', value: seedWord(shot.seed, shot.seedLocked) },
        { label: 'AUDIO', value: shot.audio ? 'generated' : 'silent' },
        { label: 'TAKES', value: `×${String(shot.takes)}` },
      ],
      // The estimate is the plan's; nothing is promised before one exists. It
      // is learned from the host's own renders, so a placed plan without one
      // says the host has not rendered this card yet rather than going quiet.
      footer:
        plan === null
          ? undefined
          : (estimateWord(plan.estimated_seconds) ?? (plan.render_host === undefined || plan.render_host === null ? undefined : 'no estimate yet')),
      ports: [
        { id: 'refs', type: 'media', side: 'left', top: 64, label: 'REFS', name: 'REFS' },
        { id: 'prompt', type: 'prompt', side: 'left', top: 124, label: 'PROMPT', name: 'PROMPT' },
        { id: 'out', type: 'media', side: 'right', top: 94, name: 'Model out' },
      ],
    },
    {
      id: 'output',
      kind: 'output',
      heading: 'OUTPUT',
      state: take?.failed === true && !take.quiet ? 'error' : take?.running === true ? 'running' : 'default',
      width: NODE_WIDTHS.output,
      rank: 3,
      take,
      active,
      footer: take === null ? 'mp4 · 24 fps · 2ch' : take.live ? (take.stage ?? take.state) : take.failed ? (take.error ?? 'failed') : '→ Renders',
      ports: [{ id: 'in', type: 'media', side: 'left', top: 84, name: 'Output in' }, ...(branches.length > 0 ? [{ id: 'out' as const, type: 'media' as const, side: 'right' as const, top: 84, name: 'Output out' }] : [])],
    },
    ...branches,
  ];
  const wires: GraphWire[] = [
    { id: 'sources-model', from: { node: 'sources', port: 'out' }, to: { node: 'model', port: 'refs' }, type: 'media', flowing: false, state: 'default' },
    { id: 'intent-guide', from: { node: 'intent', port: 'out' }, to: { node: 'guide', port: 'in' }, type: 'prompt', flowing: false, state: 'default' },
    { id: 'guide-model', from: { node: 'guide', port: 'out' }, to: { node: 'model', port: 'prompt' }, type: 'prompt', flowing: refining, state: 'default' },
    {
      id: 'model-output',
      from: { node: 'model', port: 'out' },
      to: { node: 'output', port: 'in' },
      type: 'media',
      flowing: take?.running === true,
      state: take === null && active === 0 ? 'default' : 'active',
    },
    ...branches.map((branch): GraphWire => ({
      id: `output-${branch.id}`,
      from: { node: 'output', port: 'out' },
      to: { node: branch.id, port: 'in' },
      type: 'media',
      flowing: branch.running,
      state: branch.state === 'error' ? 'invalid' : branch.live ? 'default' : 'active',
    })),
  ];
  return ltx ? {
    nodes: nodes.filter((node) => node.kind !== 'guide'),
    wires: [...wires.filter((wire) => wire.from.node !== 'guide' && wire.to.node !== 'guide'), { id: 'intent-model', from: { node: 'intent', port: 'out' }, to: { node: 'model', port: 'prompt' }, type: 'prompt', flowing: false, state: 'default' }],
  } : { nodes, wires };
};
