import type { CardEngine, HostSpeed, QualityOption, RenderPlan } from '../api';
import { frameCount } from '../components/LengthSlider/frames';
import type { ComposerState, DraftReference } from './composer.types';

/**
 * The engine tier of a shot, read against the Quality preset it departs from.
 *
 * A preset names an adapter and a step count. The engine tier unfolds it so
 * the steps, the adapter, its strength and the canvas can each be changed on
 * their own, and every change reads as a delta on the preset rather than
 * replacing it: the preset keeps its selection, each departure says what it
 * was, and a reset puts back exactly the preset's value. These helpers are
 * pure so the slate, the editor and the tests read one definition.
 */

export type QualityName = QualityOption['name'];
export type ShotMode = 't2va' | 'fl2va' | 'ref2va';

/** The canvas a shot renders at: the card's trained edge, the draft edge, or an exact size. */
export type CanvasChoice = { kind: 'trained' } | { kind: 'draft' } | { kind: 'custom'; width: number; height: number };

/** How a reference render sizes its references: ComfyUI's two choices. */
export type SizingChoice = 'match' | 'max';

/** The values the engine tier edits, as the plan will resolve them. */
export interface EngineValues {
  /** The card adapter, or null for the full step schedule. */
  adapter: string | null;
  steps: number;
  /** The strength sent with the adapter; null leaves the card's default, and no adapter has none. */
  strength: number | null;
  canvas: CanvasChoice;
  /** The sampler the render uses. */
  sampler: string;
  /** The sigma schedule the render uses. */
  scheduler: string;
  /** The video shift the render uses; null keeps the model's built-in value. */
  videoShift: number | null;
  /** The audio shift the render uses; null keeps the model's built-in value. */
  audioShift: number | null;
  /** How a reference render sizes its references; null for any other mode. */
  referenceSizing: SizingChoice | null;
}

export type EngineField = keyof EngineValues;

/** A field the shot has departed from its preset on. */
export interface EngineDelta {
  field: EngineField;
  /** The preset's value, as the editor words it: `4`, `turbo_4step`, `trained`. */
  was: string;
}

/** The composer fields the engine tier reads. */
export type EngineShot = Pick<
  ComposerState,
  'quality' | 'lora' | 'steps' | 'loraStrength' | 'size' | 'canvas' | 'sampler' | 'scheduler' | 'videoShift' | 'audioShift' | 'referenceFidelity'
>;

/** The sampler the engine uses when a shot names none, as the card publishes it. */
export const defaultSampler = (engine: CardEngine | undefined): string => engine?.default_sampler ?? 'res_multistep';

/** The schedule the engine uses when a shot names none, as the card publishes it. */
export const defaultScheduler = (engine: CardEngine | undefined): string => engine?.default_scheduler ?? 'simple';

/**
 * The shift a render with an adapter uses when the shot sets none: the
 * adapter's own, else the card's, else null, the model's built-in value.
 * The planner resolves it the same way.
 */
export const adapterShift = (engine: CardEngine | undefined, adapter: string | null, which: 'video' | 'audio'): number | null => {
  const chosen = adapter === null ? undefined : engine?.adapters?.find((candidate) => candidate.name === adapter);
  const own = which === 'video' ? chosen?.video_shift : chosen?.audio_shift;
  const card = which === 'video' ? engine?.video_shift : engine?.audio_shift;
  return own ?? card ?? null;
};

/** Where that shift comes from, in the editor's words. */
export const shiftSource = (engine: CardEngine | undefined, adapter: string | null, which: 'video' | 'audio'): 'adapter' | 'card' | 'model' => {
  const chosen = adapter === null ? undefined : engine?.adapters?.find((candidate) => candidate.name === adapter);
  const own = which === 'video' ? chosen?.video_shift : chosen?.audio_shift;
  if (own !== undefined && own !== null) {
    return 'adapter';
  }
  const card = which === 'video' ? engine?.video_shift : engine?.audio_shift;
  return card === undefined || card === null ? 'model' : 'card';
};

/** The reference sizing a reference render uses when the shot names none; null for other modes. */
export const defaultSizing = (engine: CardEngine | undefined, mode: ShotMode): SizingChoice | null =>
  mode === 'ref2va' ? (engine?.default_reference_fidelity ?? 'match') : null;

/** The roles the ControlNet reads: a followed clip, a mask, and the clip behind that mask. */
export const STEERING_ROLES: ReadonlySet<DraftReference['role']> = new Set<DraftReference['role']>(['control', 'mask', 'source']);

/** Whether an attachment feeds the ControlNet rather than conditioning content. */
export const isSteering = (role: DraftReference['role']): boolean => STEERING_ROLES.has(role);

/**
 * The mode the planner derives from a request's roles: explicit, else read
 * from what is attached. The ControlNet's inputs steer structure or
 * regenerate a region; none of them decides the mode, as the planner reads them.
 */
export const derivedMode = (mode: ComposerState['mode'], roles: readonly DraftReference['role'][]): ShotMode => {
  if (mode !== 'auto') {
    return mode;
  }
  const conditioning = roles.filter((role) => !isSteering(role));
  if (conditioning.includes('reference')) {
    return 'ref2va';
  }
  return conditioning.length > 0 ? 'fl2va' : 't2va';
};

/** The shot's mode as the planner will derive it: the plan's once there is one. */
export const shotMode = (mode: ComposerState['mode'], references: readonly DraftReference[], plan: RenderPlan | null): ShotMode =>
  plan === null ? derivedMode(mode, references.map((reference) => reference.role)) : plan.mode;

/**
 * The preset a shot is on.
 *
 * The chosen name when the card offers it. Otherwise the shot came from
 * somewhere that carries only the adapter and steps (a take loaded from
 * history, a plan that moved the shot to another card), so the preset is
 * read back from them: the exact pair, else the preset with the same
 * adapter, else the full schedule when the shot names steps and no adapter,
 * else the cheapest, which is what the planner picks for a bare request.
 */
export const presetOf = (shot: Pick<EngineShot, 'quality' | 'lora' | 'steps'>, qualities: readonly QualityOption[]): QualityOption | undefined => {
  const named = qualities.find((option) => option.name === shot.quality);
  if (named !== undefined) {
    return named;
  }
  const pair = qualities.find((option) => (option.adapter ?? null) === shot.lora && option.steps === shot.steps);
  if (pair !== undefined) {
    return pair;
  }
  if (shot.lora !== null) {
    const same = qualities.find((option) => option.adapter === shot.lora);
    if (same !== undefined) {
      return same;
    }
  }
  if (shot.lora === null && shot.steps !== null) {
    const full = qualities.find((option) => (option.adapter ?? null) === null);
    if (full !== undefined) {
      return full;
    }
  }
  return qualities[0];
};

/** The adapters a card offers for a mode; an adapter with no modes serves every one. */
export const adaptersFor = (engine: CardEngine | undefined, mode: ShotMode): NonNullable<CardEngine['adapters']> =>
  (engine?.adapters ?? []).filter((adapter) => (adapter.modes ?? []).length === 0 || (adapter.modes ?? []).includes(mode));

/** The card's default strength for an adapter, when it names one. */
export const defaultStrength = (engine: CardEngine | undefined, adapter: string | null): number | null => {
  if (adapter === null) {
    return null;
  }
  return engine?.adapters?.find((candidate) => candidate.name === adapter)?.strength ?? null;
};

/**
 * The preset's own values: its adapter at its steps, the card's strength
 * for it, the trained canvas, and the engine's defaults for everything else.
 */
export const presetValues = (preset: QualityOption, engine: CardEngine | undefined, mode: ShotMode = 't2va'): EngineValues => ({
  adapter: preset.adapter ?? null,
  steps: preset.steps,
  strength: defaultStrength(engine, preset.adapter ?? null),
  canvas: { kind: 'trained' },
  sampler: defaultSampler(engine),
  scheduler: defaultScheduler(engine),
  videoShift: adapterShift(engine, preset.adapter ?? null, 'video'),
  audioShift: adapterShift(engine, preset.adapter ?? null, 'audio'),
  referenceSizing: defaultSizing(engine, mode),
});

const parseSize = (size: string): { width: number; height: number } | null => {
  const [width, height] = size.split('x').map(Number);
  return width === undefined || height === undefined || !Number.isFinite(width) || !Number.isFinite(height) ? null : { width, height };
};

/**
 * The values the shot will render with, as the planner resolves them.
 *
 * A request with neither adapter nor steps takes the preset's pair, which
 * for a fresh shot is the cheapest; steps with no adapter are a full
 * render; an adapter with no steps runs at the steps it was distilled for.
 */
export const shotValues = (shot: EngineShot, preset: QualityOption | undefined, engine: CardEngine | undefined, mode: ShotMode = 't2va'): EngineValues => {
  const bare = shot.lora === null && shot.steps === null;
  const adapter = bare ? (preset?.adapter ?? null) : shot.lora;
  const adapterSteps = adapter === null ? undefined : (engine?.adapters?.find((candidate) => candidate.name === adapter)?.steps ?? undefined);
  const steps = shot.steps ?? (bare ? preset?.steps : undefined) ?? adapterSteps ?? engine?.default_steps ?? 20;
  const strength = adapter === null ? null : (shot.loraStrength ?? defaultStrength(engine, adapter));
  const exact = shot.size === null ? null : parseSize(shot.size);
  const canvas: CanvasChoice = exact !== null ? { kind: 'custom', ...exact } : shot.canvas === 'draft' ? { kind: 'draft' } : { kind: 'trained' };
  return {
    adapter,
    steps,
    strength,
    canvas,
    sampler: shot.sampler ?? defaultSampler(engine),
    scheduler: shot.scheduler ?? defaultScheduler(engine),
    videoShift: shot.videoShift ?? adapterShift(engine, adapter, 'video'),
    audioShift: shot.audioShift ?? adapterShift(engine, adapter, 'audio'),
    referenceSizing: mode === 'ref2va' ? (shot.referenceFidelity ?? defaultSizing(engine, mode)) : null,
  };
};

/** A shift as the editor words it: `6`, or `model default` where nothing sets one. */
export const shiftWord = (shift: number | null): string => (shift === null ? 'model default' : String(shift));

const canvasWord = (canvas: CanvasChoice): string => (canvas.kind === 'custom' ? `${String(canvas.width)}×${String(canvas.height)}` : canvas.kind);

const sameCanvas = (a: CanvasChoice, b: CanvasChoice): boolean =>
  a.kind === b.kind && (a.kind !== 'custom' || b.kind !== 'custom' || (a.width === b.width && a.height === b.height));

/**
 * Where the shot departs from its preset, one entry per field.
 *
 * The strength counts only when the shot sets one the card would not: a
 * strength that follows a changed adapter is part of that change, not a
 * second one. The shifts read the same way: an adapter brings its own, so a
 * shift counts only when the shot sets one the adapter would not give.
 */
export const engineDeltas = (
  values: EngineValues,
  preset: EngineValues,
  shotStrength: number | null,
  engine: CardEngine | undefined,
  shotShifts: { video: number | null; audio: number | null } = { video: null, audio: null },
): EngineDelta[] => {
  const deltas: EngineDelta[] = [];
  if (values.steps !== preset.steps) {
    deltas.push({ field: 'steps', was: String(preset.steps) });
  }
  if (values.adapter !== preset.adapter) {
    deltas.push({ field: 'adapter', was: preset.adapter ?? 'none' });
  }
  if (values.adapter !== null && shotStrength !== null && shotStrength !== defaultStrength(engine, values.adapter)) {
    const card = defaultStrength(engine, values.adapter);
    deltas.push({ field: 'strength', was: card === null ? 'card default' : String(card) });
  }
  if (!sameCanvas(values.canvas, preset.canvas)) {
    deltas.push({ field: 'canvas', was: canvasWord(preset.canvas) });
  }
  if (values.sampler !== preset.sampler) {
    deltas.push({ field: 'sampler', was: preset.sampler });
  }
  if (values.scheduler !== preset.scheduler) {
    deltas.push({ field: 'scheduler', was: preset.scheduler });
  }
  for (const [field, which, shot] of [
    ['videoShift', 'video', shotShifts.video],
    ['audioShift', 'audio', shotShifts.audio],
  ] as const) {
    const given = adapterShift(engine, values.adapter, which);
    if (shot !== null && shot !== given) {
      deltas.push({ field, was: shiftWord(given) });
    }
  }
  if (values.referenceSizing !== preset.referenceSizing && preset.referenceSizing !== null) {
    deltas.push({ field: 'referenceSizing', was: preset.referenceSizing });
  }
  return deltas;
};

const parseRatio = (ratio: string): [number, number] => {
  const [width, height] = ratio.split(':').map(Number);
  return width !== undefined && height !== undefined && width > 0 && height > 0 ? [width, height] : [1, 1];
};

/** Reduces a `WIDTHxHEIGHT` canvas to its ratio, `1344x768` to `7:4`, so a trained canvas keeps its shape. */
export const ratioOfSize = (size: string): string | null => {
  const exact = parseSize(size);
  if (exact === null || exact.width <= 0 || exact.height <= 0) {
    return null;
  }
  const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b));
  const common = divisor(exact.width, exact.height);
  return `${String(exact.width / common)}:${String(exact.height / common)}`;
};

/**
 * The canvas a ratio renders at on a short edge, as the planner fits it.
 *
 * The same rounding and the same pixel-budget fitting as the child's
 * `choose_canvas`, so the size the editor shows is the size the plan shows.
 */
export const fitCanvas = (ratio: string, shortEdge: number, engine: Pick<CardEngine, 'canvas_multiple' | 'max_pixels'>): { width: number; height: number } => {
  const multiple = engine.canvas_multiple;
  const [ratioWidth, ratioHeight] = parseRatio(ratio);
  let width: number;
  let height: number;
  if (ratioWidth >= ratioHeight) {
    height = shortEdge;
    width = (shortEdge * ratioWidth) / ratioHeight;
  } else {
    width = shortEdge;
    height = (shortEdge * ratioHeight) / ratioWidth;
  }
  // Python rounds halves to even; a ratio that lands exactly on a half
  // multiple is vanishingly rare and the child's plan is authoritative.
  width = Math.max(multiple, Math.round(width / multiple) * multiple);
  height = Math.max(multiple, Math.round(height / multiple) * multiple);
  const budget = engine.max_pixels ?? null;
  if (budget !== null && width * height > budget) {
    if (width >= height) {
      width = Math.max(multiple, Math.floor(Math.floor(budget / height) / multiple) * multiple);
    } else {
      height = Math.max(multiple, Math.floor(Math.floor(budget / width) / multiple) * multiple);
    }
    while (width * height > budget && Math.max(width, height) > multiple) {
      if (width >= height) {
        width = Math.max(multiple, Math.floor(width / 2 / multiple) * multiple);
      } else {
        height = Math.max(multiple, Math.floor(height / 2 / multiple) * multiple);
      }
    }
  }
  return { width, height };
};

/** The pixel canvas of a choice, for the shot's ratio. */
export const canvasSize = (canvas: CanvasChoice, ratio: string, engine: CardEngine): { width: number; height: number } => {
  if (canvas.kind === 'custom') {
    return { width: canvas.width, height: canvas.height };
  }
  return fitCanvas(ratio, canvas.kind === 'draft' ? engine.draft_short_edge : engine.trained_short_edge, engine);
};

/** The ratio a shot's canvas follows: its own, else the reviewed plan's, else the card's square default. */
export const shotRatio = (aspect: string | null, size: string | null, plan: RenderPlan | null): string =>
  aspect ?? (size !== null ? ratioOfSize(size) : null) ?? (plan !== null ? `${String(plan.width)}:${String(plan.height)}` : '1:1');

/** What one render sets that its cost depends on. */
export interface RenderCost {
  sampler: string;
  steps: number;
  width: number;
  height: number;
  /** The clip length; null renders the card's default. */
  seconds: number | null;
}

/**
 * Model evaluations `sampler` makes over `steps` on this card's engine, or
 * null for a sampler the studio has no count for. The counts ride beside
 * the card's sampler list; a second-order sampler evaluates twice per step
 * and saves on its last steps.
 */
export const modelPasses = (engine: CardEngine, sampler: string, steps: number): number | null => {
  const index = (engine.samplers ?? []).indexOf(sampler);
  const cost = index < 0 ? null : (engine.sampler_passes?.[index] ?? null);
  if (cost === null) {
    return null;
  }
  const [perStep, saved] = cost;
  return Math.max(steps, perStep * steps - saved);
};

/**
 * One evaluation's cost at a canvas volume (width x height x frames): read
 * straight in log-log space between canvases the host has rendered, and
 * scaled by the card's exponents beyond them. The child's `seconds_per_pass`.
 */
export const secondsPerPass = (speed: HostSpeed, volume: number): number => {
  const points = speed.points;
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) {
    return 0;
  }
  if (volume <= first.volume) {
    return first.seconds_per_pass * (volume / first.volume) ** speed.shrink_exponent;
  }
  if (volume >= last.volume) {
    return last.seconds_per_pass * (volume / last.volume) ** speed.grow_exponent;
  }
  for (let index = 0; index + 1 < points.length; index += 1) {
    const low = points[index];
    const high = points[index + 1];
    if (low !== undefined && high !== undefined && low.volume <= volume && volume <= high.volume) {
      const share = Math.log(volume / low.volume) / Math.log(high.volume / low.volume);
      return Math.exp(Math.log(low.seconds_per_pass) + share * Math.log(high.seconds_per_pass / low.seconds_per_pass));
    }
  }
  return last.seconds_per_pass;
};

/**
 * Wall clock for a render on the card's host, from what that host has
 * learned from its own renders; null before its first, or for a sampler the
 * studio cannot count. The child's `estimate_seconds` term for term, so the
 * editor's figure is the one the plan will show.
 */
export const estimateSeconds = (engine: CardEngine | undefined, render: RenderCost): number | null => {
  const speed = engine?.speed ?? null;
  if (engine === undefined || speed === null) {
    return null;
  }
  const passes = modelPasses(engine, render.sampler, render.steps);
  if (passes === null) {
    return null;
  }
  const frames = frameCount(render.seconds ?? engine.default_seconds, engine.fps, {
    multiple: engine.frame_grid_multiple ?? 1,
    offset: engine.frame_grid_offset ?? 0,
  });
  const volume = render.width * render.height * frames;
  return Math.trunc(speed.start_seconds + passes * secondsPerPass(speed, volume) + speed.tail_seconds);
};

/** A size snapped to the card's multiple and checked against its budget, or why it cannot be used. */
export const snapCanvas = (width: number, height: number, engine: Pick<CardEngine, 'canvas_multiple' | 'max_pixels'>): { width: number; height: number } | { error: string } => {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { error: 'both edges must be positive numbers' };
  }
  const multiple = engine.canvas_multiple;
  const snapped = { width: Math.max(multiple, Math.round(width / multiple) * multiple), height: Math.max(multiple, Math.round(height / multiple) * multiple) };
  // The request contract bounds each edge at two to four digits.
  if (snapped.width < 10 || snapped.height < 10 || snapped.width > 9999 || snapped.height > 9999) {
    return { error: 'each edge must be 10 to 9999 pixels' };
  }
  const budget = engine.max_pixels ?? null;
  if (budget !== null && snapped.width * snapped.height > budget) {
    return { error: `over the card's ${(budget / 1_000_000).toFixed(2)} MP budget` };
  }
  return snapped;
};
