import type { QualityOption, ReadinessReport, RenderPlan } from '../../api';
import type { EngineFieldName, EngineSettingsProps, QualityEditorProps } from '../../components/QualityEditor';
import {
  adapterShift,
  adaptersFor,
  canvasSize,
  defaultStrength,
  engineDeltas,
  estimateSeconds,
  presetOf,
  presetValues,
  ratioOfSize,
  shiftSource,
  shiftWord,
  shotMode,
  shotRatio,
  shotValues,
  snapCanvas,
  type ComposerState,
  type EnginePatch,
} from '../../state';
import { estimateWord } from './facts';

/** The composer fields and actions the quality control reads and drives. */
export type QualityShot = Pick<
  ComposerState,
  | 'quality'
  | 'lora'
  | 'steps'
  | 'loraStrength'
  | 'size'
  | 'canvas'
  | 'aspect'
  | 'mode'
  | 'references'
  | 'model'
  | 'sampler'
  | 'scheduler'
  | 'videoShift'
  | 'audioShift'
  | 'referenceFidelity'
  | 'seconds'
  | 'applyQuality'
  | 'setEngine'
>;

/** What a screen needs to draw the quality control and word the slate. */
export interface QualityModel {
  /** The card's presets, cheapest first; empty when readiness names none. */
  qualities: QualityOption[];
  /** The preset the shot is on. */
  preset: QualityOption | undefined;
  /** The slate's reading: `Standard · ~6 min`, `Standard + 2 changes · ~7 min`. */
  word: string;
  /** The editor's props, or null where the card offers no presets. */
  editor: QualityEditorProps | null;
}

/** `1 change`, `3 changes`. */
export const changesWord = (count: number): string => `${String(count)} change${count === 1 ? '' : 's'}`;

/** The composer fields the change count reads. */
export type EngineCountShot = Omit<QualityShot, 'applyQuality' | 'setEngine'>;

/**
 * How many engine fields the shot departs from its preset on; the slate and
 * the graph count with this one definition.
 */
export const engineChangeCount = (shot: EngineCountShot, report: ReadinessReport | null, plan: RenderPlan | null): number => {
  const card = plan?.model ?? shot.model ?? report?.default_model ?? null;
  const qualities = (report?.qualities ?? []).filter((option) => option.model === card);
  const preset = presetOf(shot, qualities);
  if (preset === undefined) {
    return 0;
  }
  const engine = (report?.engines ?? []).find((candidate) => candidate.model === card);
  const mode = shotMode(shot.mode, shot.references, plan);
  return engineDeltas(shotValues(shot, preset, engine, mode), presetValues(preset, engine, mode), shot.loraStrength, engine, {
    video: shot.videoShift,
    audio: shot.audioShift,
  }).length;
};

/**
 * The quality control of a shot: its preset, the engine tier unfolded from
 * it, and what the shot costs as it stands.
 *
 * Every engine-tier edit writes the adapter and the steps together and pins
 * the preset's name. A request with neither is the planner's bare default,
 * so an edit must never fall back into it; and without the name, an edit
 * that happens to reach another preset's pair would move the selection.
 */
export const qualityModel = (shot: QualityShot, report: ReadinessReport | null, plan: RenderPlan | null, fallbackWord: string): QualityModel => {
  const card = plan?.model ?? shot.model ?? report?.default_model ?? null;
  const qualities = (report?.qualities ?? []).filter((option) => option.model === card);
  const preset = presetOf(shot, qualities);
  if (preset === undefined) {
    return { qualities, preset, word: fallbackWord, editor: null };
  }
  const engine = (report?.engines ?? []).find((candidate) => candidate.model === card);
  const mode = shotMode(shot.mode, shot.references, plan);
  const values = shotValues(shot, preset, engine, mode);
  const base = presetValues(preset, engine, mode);
  // Steps and adapter changes read without the card's engine facts; only
  // the canvas and the cost need them.
  const deltas = engineDeltas(values, base, shot.loraStrength, engine, { video: shot.videoShift, audio: shot.audioShift });
  const ratio = shotRatio(shot.aspect, shot.size, plan);
  const size = engine === undefined ? null : canvasSize(values.canvas, ratio, engine);
  const trained = engine === undefined ? null : canvasSize({ kind: 'trained' }, ratio, engine);
  // The reviewed plan is the authority on cost; before one, the editor's own
  // figure from what the card's host has learned, and the preset's where the
  // card has no engine facts. Both are null before the host's first render.
  const shotSeconds =
    plan !== null
      ? (plan.estimated_seconds ?? null)
      : size !== null
        ? estimateSeconds(engine, { sampler: values.sampler, steps: values.steps, ...size, seconds: shot.seconds })
        : null;
  const presetSeconds =
    trained !== null ? estimateSeconds(engine, { sampler: base.sampler, steps: preset.steps, ...trained, seconds: shot.seconds }) : (preset.estimated_seconds ?? null);
  const estimate = estimateWord(deltas.length === 0 && shotSeconds === null ? presetSeconds : shotSeconds);
  const word = `${preset.title}${deltas.length > 0 ? ` + ${changesWord(deltas.length)}` : ''}${estimate === null ? '' : ` · ${estimate}`}`;
  const pin = (patch: EnginePatch): void => {
    shot.setEngine({ quality: preset.name, lora: values.adapter, steps: values.steps, ...patch });
  };
  const keepShape = (): EnginePatch => ({ aspect: shot.aspect ?? (shot.size === null ? null : ratioOfSize(shot.size)) });
  const adapterSteps = (adapter: string | null): number =>
    adapter === null ? (engine?.default_steps ?? preset.steps) : (engine?.adapters?.find((candidate) => candidate.name === adapter)?.steps ?? values.steps);
  const onAdapter = (adapter: string | null): void => {
    // An adapter runs at the steps it was distilled for, and a strength
    // belongs to the adapter it was set for.
    pin({ lora: adapter, steps: adapterSteps(adapter), loraStrength: null });
  };
  const onResetField = (field: EngineFieldName): void => {
    switch (field) {
      case 'steps':
        pin({ steps: base.steps });
        return;
      case 'adapter':
        onAdapter(base.adapter);
        return;
      case 'strength':
        pin({ loraStrength: null });
        return;
      case 'canvas':
        pin({ canvas: null, size: null, ...keepShape() });
        return;
      case 'sampler':
        pin({ sampler: null });
        return;
      case 'scheduler':
        pin({ scheduler: null });
        return;
      case 'videoShift':
        pin({ videoShift: null });
        return;
      case 'audioShift':
        pin({ audioShift: null });
        return;
      case 'referenceSizing':
        pin({ referenceFidelity: null });
        return;
    }
  };
  const was = Object.fromEntries(deltas.map((delta) => [delta.field, delta.was])) as Partial<Record<EngineFieldName, string>>;
  // The engine's own choices beyond the preset, offered once the card
  // publishes its lists; a host that publishes none renders its defaults.
  const shiftDefault = (which: 'video' | 'audio'): string => {
    const shift = adapterShift(engine, values.adapter, which);
    return shift === null ? 'model default' : `${shiftWord(shift)} · ${shiftSource(engine, values.adapter, which)}`;
  };
  const settings: EngineSettingsProps | undefined =
    engine === undefined || (engine.samplers ?? []).length === 0
      ? undefined
      : {
          sampler: values.sampler,
          samplers: engine.samplers ?? [],
          onSampler: (sampler) => {
            pin({ sampler: sampler === (engine.default_sampler ?? null) ? null : sampler });
          },
          scheduler: values.scheduler,
          schedulers: engine.schedulers ?? [],
          onScheduler: (scheduler) => {
            pin({ scheduler: scheduler === (engine.default_scheduler ?? null) ? null : scheduler });
          },
          videoShift: shot.videoShift,
          audioShift: shot.audioShift,
          videoShiftDefault: shiftDefault('video'),
          audioShiftDefault: shiftDefault('audio'),
          shiftBounds: engine.shift_bounds ?? [0.01, 100],
          onVideoShift: (shift) => {
            pin({ videoShift: shift });
          },
          onAudioShift: (shift) => {
            pin({ audioShift: shift });
          },
          ...(values.referenceSizing === null
            ? {}
            : {
                referenceSizing: values.referenceSizing,
                onReferenceSizing: (sizing: 'match' | 'max') => {
                  pin({ referenceFidelity: sizing === (engine.default_reference_fidelity ?? 'match') ? null : sizing });
                },
              }),
        };
  const editor: QualityEditorProps = {
    presets: qualities.map((option) => ({ name: option.name, title: option.title })),
    preset: preset.name,
    onPreset: (name) => {
      const chosen = qualities.find((option) => option.name === name);
      if (chosen !== undefined) {
        shot.applyQuality(chosen);
      }
    },
    onReset: () => {
      shot.applyQuality(preset);
    },
    // What the preset resolves to as the shot stands; the slate already says
    // which preset and what it costs.
    summary: [
      `${String(values.steps)} steps`,
      values.adapter ?? 'no adapter',
      ...(size === null ? [] : [`${String(size.width)}×${String(size.height)}`]),
    ].join(' · '),
    engine:
      engine === undefined || size === null
        ? undefined
        : {
            steps: values.steps,
            onSteps: (steps) => {
              pin({ steps });
            },
            adapter: values.adapter,
            distilledSteps: values.adapter === null ? null : (engine.adapters?.find((candidate) => candidate.name === values.adapter)?.steps ?? null),
            adapters: adaptersFor(engine, mode).map((adapter) => ({ name: adapter.name, meta: adapter.steps === undefined || adapter.steps === null ? 'any steps' : `${String(adapter.steps)} steps` })),
            fullSchedule: `full schedule · ${String(engine.default_steps)} steps`,
            onAdapter,
            strength: shot.lora === null ? null : shot.loraStrength,
            cardStrength: defaultStrength(engine, values.adapter),
            onStrength: (strength) => {
              pin({ loraStrength: strength });
            },
            canvas: values.canvas.kind,
            canvasSize: size,
            draftAvailable: engine.draft_short_edge < engine.trained_short_edge,
            onCanvas: (kind) => {
              if (kind === 'custom') {
                // Custom opens on the canvas the shot is at, so it starts
                // from something that renders.
                pin({ canvas: null, size: `${String(size.width)}x${String(size.height)}` });
              } else {
                pin({ canvas: kind === 'draft' ? 'draft' : null, size: null, ...keepShape() });
              }
            },
            onCustomSize: (width, height) => {
              const snapped = snapCanvas(width, height, engine);
              if ('error' in snapped) {
                return snapped.error;
              }
              pin({ canvas: null, size: `${String(snapped.width)}x${String(snapped.height)}` });
              return null;
            },
            was,
            onResetField,
            estimate: estimateWord(shotSeconds),
            presetEstimate: estimateWord(presetSeconds),
            settings,
          },
  };
  return { qualities, preset, word, editor };
};
