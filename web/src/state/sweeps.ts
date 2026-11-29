import type { RenderPlan, RenderRequest, RenderResult, Status } from '../api';

/** Seeds live in 32 bits. */
export const SEED_SPAN = 4294967296;

/** The seed of the index-th member of a sweep from its base seed. */
export const seedAt = (base: number, index: number): number => (base + index) % SEED_SPAN;

/** A random seed in the span. */
export const randomSeed = (): number => {
  const words = new Uint32Array(1);
  crypto.getRandomValues(words);
  return words[0] ?? 0;
};

/** A fresh client id: sixteen random bytes as hex, within the identifier and batch grammars. */
export const randomId = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

/**
 * The plan fields a sweep holds fixed; a later member whose plan differs in
 * any of them stops the sweep rather than mixing models, canvases, adapters,
 * engine settings or hosts into one comparison. Only the seed varies.
 */
const SWEEP_FIXED = [
  'model',
  'mode',
  'seconds',
  'frames',
  'fps',
  'width',
  'height',
  'steps',
  'adapter',
  'adapter_strength',
  'sampler',
  'scheduler',
  'video_shift',
  'audio_shift',
  'reference_fidelity',
  'audio',
  'lane',
  'render_host',
  // LTX's workflow, as the plan resolved it from the request and the card.
  'pipeline',
  'decoder',
  'guidance',
  'sampling_stage_steps',
  'temporal_upscalings',
  'generated_keyframe_interval',
  'duration',
  'duration_min_seconds',
  'control_kind',
  'control_strength',
  'control_start',
  'control_end',
  'audio_conditioning',
  'editing',
  'inpainting',
  'motion_tracks',
  'union_control',
  'prompt_relay',
] as const;

/** The shape of a plan for sweep comparison. */
export const planShape = (plan: RenderPlan): string =>
  JSON.stringify(SWEEP_FIXED.map((key) => plan[key] ?? null));

const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
};

/** A request without the fields that vary between sweep members. */
export const sweepBase = (input: RenderRequest): RenderRequest => {
  const rest = { ...input };
  delete rest.seed;
  delete rest.plan_digest;
  delete rest.batch;
  return rest;
};

/** Whether the members differ by seed alone, so the sweep can run again as one. */
export const uniform = (members: readonly Status<RenderRequest, RenderResult>[]): boolean => {
  const shapes = new Set(members.map((member) => (member.input ? JSON.stringify(canonical(sweepBase(member.input))) : null)));
  return shapes.size === 1 && !shapes.has(null);
};

export interface BatchGroup {
  kind: 'batch';
  batch: string;
  /** Oldest first, then by seed. */
  members: Status<RenderRequest, RenderResult>[];
}

export interface SingleRow {
  kind: 'single';
  row: Status<RenderRequest, RenderResult>;
}

/**
 * Rows newest first, with each batch collapsed into one group at the place
 * of its newest member; a batch of one stays a plain row.
 */
export const grouped = (rows: readonly Status<RenderRequest, RenderResult>[]): (BatchGroup | SingleRow)[] => {
  const seen = new Set<string>();
  const out: (BatchGroup | SingleRow)[] = [];
  for (const row of rows) {
    const batch = row.input?.batch ?? null;
    if (batch === null) {
      out.push({ kind: 'single', row });
      continue;
    }
    if (seen.has(batch)) {
      continue;
    }
    seen.add(batch);
    const members = rows
      .filter((candidate) => candidate.input?.batch === batch)
      .sort((left, right) => left.submitted_at - right.submitted_at || (left.input?.seed ?? 0) - (right.input?.seed ?? 0));
    if (members.length === 1) {
      out.push({ kind: 'single', row });
    } else {
      out.push({ kind: 'batch', batch, members });
    }
  }
  return out;
};

/** Progress of a batch: succeeded members count whole, running ones by their progress. */
export const batchProgress = (members: readonly Status<RenderRequest, RenderResult>[]): number =>
  members.length === 0 ? 0 : members.reduce((sum, member) => sum + (member.state === 'succeeded' ? 1 : (member.progress ?? 0)), 0) / members.length;
