import { type AssetRecord, PROMPT_MAX_CHARS, type ReadinessReport, type RenderPlan, type RenderRequest, type RenderResult, type Status, promptLength } from '../../api';
import type { ReferenceKind } from '../../components/ReferenceChip';
import type { ComposerState, DraftReference } from '../../state';

/** The role a chip shows: `start`, `end`, `at 3 s`, `audio ref`, `style`, `follows`, `region`, `regenerates`. */
export const referenceRole = (reference: DraftReference, ltx = false): string => {
  // An LTX shot's sound is its source audio and its clip the source it edits.
  if (ltx && reference.role === 'reference' && reference.kind === 'audio') return 'source audio';
  if (ltx && reference.role === 'source') return 'source clip';
  if (ltx && reference.role === 'mask') return 'mask';
  switch (reference.role) {
    case 'first_frame':
      return 'start';
    case 'last_frame':
      return 'end';
    case 'keyframe':
      return `at ${String(reference.at ?? 0)} s`;
    case 'reference':
      return reference.kind === 'audio' ? 'audio ref' : 'style';
    case 'control':
      return 'follows';
    case 'mask':
      return 'region';
    case 'motion_tracks':
      return 'motion paths';
    case 'source':
      return 'regenerates';
  }
};

/** The chip's kind from the asset's. */
export const chipKind = (kind: AssetRecord['kind']): ReferenceKind => (kind === 'data' ? 'data' : kind === 'audio' ? 'audio' : kind === 'image' ? 'image' : 'clip');

const modes: Record<ComposerState['mode'], string> = {
  auto: 'auto',
  t2va: 'text → video + audio',
  fl2va: 'frames → video + audio',
  ref2va: 'refs → video + audio',
};

const workflows: Record<string, string> = {
  distilled_two_stage: 'Distilled · two stages',
  dev_two_stage: 'Dev · two stages',
  hq_two_stage: 'High quality · two stages',
  retake: 'Retake a region',
  extend: 'Extend a clip',
  dfr: 'Detailing with DFR',
  motion_tracks: 'Motion paths',
  inpaint: 'Inpaint or expand a clip',
};

/** An LTX workflow in the page's words; a name this page does not know is shown as it is. */
export const workflowWord = (pipeline: string | null | undefined): string => (pipeline == null ? 'card default' : (workflows[pipeline] ?? pipeline));

const decoders: Record<string, string> = { convolutional: 'standard decoder', diffusion: 'diffusion decoder' };

/** The LTX video decoder in the page's words; the card's convolutional decoder is the standard one. */
export const decoderWord = (decoder: string | null | undefined): string => decoders[decoder ?? 'convolutional'] ?? decoder ?? 'standard decoder';

const canvasSources: Record<string, string> = { size: 'as set', aspect_ratio: 'from the frame', keyframe: 'from the start frame', card: 'card default' };

/** Where a planned canvas came from, in the page's words. */
export const canvasFromWord = (source: string | null | undefined): string | undefined => (source == null ? undefined : (canvasSources[source] ?? source));

const engines: Record<string, string> = { comfy: 'ComfyUI', mlx_video: 'Apple MLX' };
const accelerators: Record<string, string> = { cuda: 'NVIDIA', rocm: 'AMD', vulkan: 'Vulkan', metal: 'Apple', cpu: 'CPU' };

/**
 * A render lane as a person reads it: `comfy-cuda` is `ComfyUI · NVIDIA`,
 * `mlx_video-metal` is `Apple MLX`. A lane this page does not know is shown
 * as it is.
 */
export const laneWord = (lane: string | null | undefined): string | undefined => {
  if (lane == null) return undefined;
  const [engine = lane, accelerator] = lane.split('-');
  const engineName = engines[engine];
  if (engineName === undefined) return lane;
  if (engine === 'mlx_video') return engineName;
  const acceleratorName = accelerator === undefined ? undefined : accelerators[accelerator];
  return acceleratorName === undefined ? engineName : `${engineName} · ${acceleratorName}`;
};

/**
 * Guided LTX sampling in plain words: how strongly the prompt steers the
 * picture and the sound, and the motion-coherence and sound-sync terms.
 */
export const guidanceWord = (guidance: { video_cfg?: number; audio_cfg?: number; stg_scale?: number; modality_scale?: number } | null | undefined): { value: string; meta?: string } | null => {
  if (guidance == null) return null;
  const value = [guidance.video_cfg === undefined ? null : `picture ${String(guidance.video_cfg)}`, guidance.audio_cfg === undefined ? null : `sound ${String(guidance.audio_cfg)}`].filter((part) => part !== null).join(' · ');
  const meta = [guidance.stg_scale === undefined ? null : `motion coherence ${String(guidance.stg_scale)}`, guidance.modality_scale === undefined ? null : `sound sync ${String(guidance.modality_scale)}`].filter((part) => part !== null).join(' · ');
  if (value === '' && meta === '') return null;
  return { value: value === '' ? 'card default' : value, ...(meta === '' ? {} : { meta }) };
};

/** The mode as the slate reads it; the plan's when reviewed, else the choice. */
export const modeWord = (mode: ComposerState['mode'], plan: RenderPlan | null): string => (plan !== null ? modes[plan.mode] : modes[mode]);

/** The slate's length: `4 s · 107 fr` from the plan, else the choice or the length the card renders when none is chosen. */
export const lengthWord = (seconds: number | null, plan: RenderPlan | null, readiness: ReadinessReport | null, model: string | null = null): string => {
  if (plan !== null) {
    return `${plan.duration === 'auto' ? 'up to ' : ''}${String(plan.seconds)} s · ${String(plan.frames)} fr`;
  }
  if (seconds !== null) {
    return `${String(seconds)} s`;
  }
  const engine = readiness?.engines?.find((candidate) => candidate.model === (model ?? readiness.default_model));
  // The card's default is what a blank length renders (five seconds on an
  // LTX card, whose minimum is one); its minimum is not.
  const blank = engine?.default_seconds ?? readiness?.clip_seconds?.[0];
  return blank === undefined ? 'default' : `${String(blank)} s · default`;
};

/** The slate's frame: the plan's canvas, else the choice, else the card's default; a draft says so. */
export const frameWord = (aspect: string | null, size: string | null, plan: RenderPlan | null, canvas: 'draft' | null = null): string => {
  if (plan !== null) {
    return `${aspect ?? ''}${aspect !== null ? ' · ' : ''}${String(plan.width)}×${String(plan.height)}${plan.canvas_edge === 'draft' ? ' · draft' : ''}`;
  }
  if (size !== null) {
    return size;
  }
  return `${aspect ?? 'card default'}${canvas === 'draft' ? ' · draft' : ''}`;
};

/** The slate's steps: `4 · fastest` up to the fast bound. */
export const stepsWord = (steps: number | null, plan: RenderPlan | null, fastUpTo = 4): string => {
  const value = plan?.steps ?? steps;
  if (value === null) {
    return 'card default';
  }
  return value <= fastUpTo ? `${String(value)} · fastest` : String(value);
};

/** The slate's seed: the number, `auto`, with a lock when held. */
export const seedWord = (seed: number | null, locked: boolean): string => (seed === null ? 'auto' : locked ? `${String(seed)} · locked` : String(seed));

/** The hint beside Render: the estimate, or what is still needed. */
export const renderHint = (prompt: string, plan: RenderPlan | null, planning: boolean, unready = 'not placed'): string => {
  if (prompt.trim().length === 0) {
    return 'write something to render';
  }
  const over = promptLength(prompt) - PROMPT_MAX_CHARS;
  if (over > 0) {
    return `${String(over)} characters over the limit`;
  }
  if (planning) {
    return 'planning';
  }
  if (plan === null) {
    return 'plan to render';
  }
  if (plan.render_host === undefined || plan.render_host === null) {
    // A placement still coming up is said as such, not as absent.
    return `the model is ${unready}`;
  }
  const minutes = plan.estimated_seconds === undefined || plan.estimated_seconds === null ? null : Math.max(1, Math.round(plan.estimated_seconds / 60));
  // The estimate is learned from the host's own renders, so before its first
  // there is none, and the readout says so rather than going quiet.
  return minutes === null ? `on ${plan.render_host} · no estimate yet` : `est. ${String(minutes)} min on ${plan.render_host}`;
};

/** Seconds since a row was submitted, as `18 s` or `2 min 01`. */
export const elapsedWord = (submittedAt: number, finishedAt: number | null | undefined, now: number): string => {
  const end = finishedAt ?? Math.floor(now / 1000);
  const seconds = Math.max(0, end - submittedAt);
  if (seconds < 60) {
    return `${String(seconds)} s`;
  }
  return `${String(Math.floor(seconds / 60))} min ${String(seconds % 60).padStart(2, '0')}`;
};

/**
 * How a take stands, as a card or a row draws it. A queued take is not yet
 * rendering, a cancelled one is not a failure, a take whose runner lost
 * contact after the host accepted it is still rendering, and one whose
 * submission never confirmed may not have started.
 */
export const takeStatus = (row: Status<RenderRequest, RenderResult>, pruned?: ReadonlySet<string>): 'succeeded' | 'running' | 'queued' | 'cancelled' | 'uncertain' | 'failed' | 'removed' => {
  // A finished take whose clip went to make room for newer ones.
  if (row.state === 'succeeded' && row.result != null && pruned?.has(row.result.job_id) === true) return 'removed';
  switch (row.state) {
    case 'succeeded':
    case 'running':
    case 'queued':
    case 'cancelled':
      return row.state;
    case 'interrupted':
      return row.submission === 'accepted' ? 'running' : 'uncertain';
    case 'failed':
      return 'failed';
  }
};

/** What a settled take that has no clip says on its frame. */
export const takeFailure = (row: Status<RenderRequest, RenderResult>, pruned?: ReadonlySet<string>): string => {
  const status = takeStatus(row, pruned);
  if (status === 'removed') return 'clip removed';
  if (status === 'cancelled') return 'cancelled';
  if (status === 'uncertain') return 'may not have started';
  return row.error ?? 'failed';
};

/** A span of seconds as the page says it: `40 s`, `4 min`. */
const spanWord = (seconds: number): string => (seconds < 60 ? `${String(Math.max(1, Math.round(seconds)))} s` : `${String(Math.round(seconds / 60))} min`);

/**
 * How long a take has left, from its plan's estimate and its own progress:
 * `about 4 min left` once it runs, `about 4 min once it starts` while queued, nothing
 * without an estimate. Progress, once measured, outweighs the estimate.
 */
export const remainingWord = (row: Status<RenderRequest, RenderResult>, estimate: { seconds: number; runningSince?: number | undefined } | undefined, now: number): string | undefined => {
  if (row.state === 'queued') return estimate === undefined ? undefined : `about ${spanWord(estimate.seconds)} once it starts`;
  if (row.state !== 'running' || estimate?.runningSince === undefined) return undefined;
  const elapsed = Math.max(0, (now - estimate.runningSince) / 1000);
  const progress = row.progress ?? null;
  const left = progress !== null && progress >= 0.05 ? (elapsed * (1 - progress)) / progress : estimate.seconds - elapsed;
  return left <= 5 ? 'finishing' : `about ${spanWord(left)} left`;
};

/** A take's name: `take · seed 7`, `take · seed auto`. */
export const takeTitle = (row: Status<RenderRequest, RenderResult>): string => {
  const seed = row.input?.seed;
  return `take · seed ${seed === undefined || seed === null ? 'auto' : String(seed)}`;
};

/**
 * A finished take's facts: `1344×768 · seed 7 · rendered in 2 min 01`. The
 * render time is named, so it is not read as the clip's length.
 */
export const takeMeta = (row: Status<RenderRequest, RenderResult>): string => {
  const result = row.result;
  const parts: string[] = [];
  if (result !== undefined && result !== null) {
    parts.push(`${String(result.width)}×${String(result.height)}`);
  }
  const seed = row.input?.seed;
  if (seed !== undefined && seed !== null) {
    parts.push(`seed ${String(seed)}`);
  }
  if (result?.total_generation_time !== undefined && result.total_generation_time !== null) {
    parts.push(`rendered in ${elapsedWord(0, Math.round(result.total_generation_time), 0)}`);
  }
  return parts.join(' · ');
};

/** The thumbnail of a finished take, served by the child. */
export const thumbOf = (row: Status<RenderRequest, RenderResult>, media: { render: (path: string) => URL }, pruned?: ReadonlySet<string>): string | undefined => {
  if (row.result != null && pruned?.has(row.result.job_id) === true) return undefined;
  const path = row.result?.thumbnail_path;
  return path === undefined || path === null ? undefined : media.render(path).toString();
};

/** The clip of a finished take, served by the child. */
export const clipOf = (row: Status<RenderRequest, RenderResult>, media: { render: (path: string) => URL }, pruned?: ReadonlySet<string>): string | undefined => {
  if (row.result != null && pruned?.has(row.result.job_id) === true) return undefined;
  const path = row.result?.video_path;
  return path === undefined ? undefined : media.render(path).toString();
};

/** The mode control's options: the child decides under auto. */
export const MODES = [
  { label: 'auto', value: 'auto' },
  { label: 'text', value: 't2va' },
  { label: 'frames', value: 'fl2va' },
  { label: 'refs', value: 'ref2va' },
] as const;

/** A render estimate as the graph shows it: whole minutes, `~5 min`; nothing without one. */
export const estimateWord = (seconds: number | null | undefined): string | null =>
  seconds === undefined || seconds === null ? null : `~${String(Math.max(1, Math.round(seconds / 60)))} min`;
