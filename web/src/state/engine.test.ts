import { describe, expect, it } from 'vitest';
import type { CardEngine, QualityOption } from '../api';
import {
  adapterShift,
  adaptersFor,
  canvasSize,
  engineDeltas,
  estimateSeconds,
  fitCanvas,
  modelPasses,
  presetOf,
  presetValues,
  ratioOfSize,
  secondsPerPass,
  shiftSource,
  shotMode,
  shotRatio,
  shotValues,
  snapCanvas,
} from './engine';

const engine: CardEngine = {
  model: 'h3',
  default_steps: 20,
  canvas_multiple: 32,
  trained_short_edge: 768,
  draft_short_edge: 480,
  max_pixels: 1032192,
  adapters: [
    { name: 'turbo_4step', steps: 4, strength: 1, modes: ['t2va', 'fl2va'] },
    { name: 'turbo_8step', steps: 8, strength: 0.9, modes: ['t2va', 'fl2va'] },
    { name: 'turbo_ref', steps: 4, strength: null, modes: ['ref2va'] },
  ],
  default_seconds: 4,
  fps: 24,
  frame_grid_multiple: 17,
  frame_grid_offset: 5,
  samplers: ['res_multistep', 'heun', 'heunpp2'],
  sampler_passes: [[1, 0], [2, 1], [3, 3]],
  // One render at 768x768 over 107 frames: 10 s per evaluation.
  speed: {
    host: 'kite6',
    renders: 1,
    points: [{ volume: 768 * 768 * 107, seconds_per_pass: 10, renders: 1 }],
    start_seconds: 0,
    tail_seconds: 12,
    grow_exponent: 1.5,
    shrink_exponent: 1,
  },
};

const qualities: QualityOption[] = [
  { model: 'h3', name: 'draft', title: 'Draft', adapter: 'turbo_4step', steps: 4, note: '', estimated_seconds: 272 },
  { model: 'h3', name: 'standard', title: 'Standard', adapter: 'turbo_8step', steps: 8, note: '', estimated_seconds: 364 },
  { model: 'h3', name: 'best', title: 'Best', adapter: null, steps: 20, note: '', estimated_seconds: 640 },
];

const shot = (over: Partial<Parameters<typeof shotValues>[0]> = {}): Parameters<typeof shotValues>[0] => ({
  quality: null,
  lora: null,
  steps: null,
  loraStrength: null,
  size: null,
  canvas: null,
  sampler: null,
  scheduler: null,
  videoShift: null,
  audioShift: null,
  referenceFidelity: null,
  ...over,
});

describe('the preset a shot is on', () => {
  it('is the chosen name, else read back from the pair', () => {
    expect(presetOf({ quality: 'best', lora: 'turbo_4step', steps: 6 }, qualities)?.name).toBe('best');
    expect(presetOf({ quality: null, lora: 'turbo_8step', steps: 8 }, qualities)?.name).toBe('standard');
    // A changed step count keeps the preset of its adapter.
    expect(presetOf({ quality: null, lora: 'turbo_8step', steps: 11 }, qualities)?.name).toBe('standard');
    // Steps with no adapter are the full schedule.
    expect(presetOf({ quality: null, lora: null, steps: 12 }, qualities)?.name).toBe('best');
    // A bare shot is the cheapest, which is what the planner picks.
    expect(presetOf({ quality: null, lora: null, steps: null }, qualities)?.name).toBe('draft');
    // A name another card offered is read back from the pair on this one.
    expect(presetOf({ quality: 'standard', lora: 'turbo_4step', steps: 4 }, qualities.filter((option) => option.name !== 'standard'))?.name).toBe('draft');
    expect(presetOf({ quality: null, lora: null, steps: null }, [])).toBeUndefined();
  });
});

describe('engine values and deltas', () => {
  it('reads a bare shot as its preset and finds no change', () => {
    const draft = qualities[0] as QualityOption;
    const values = shotValues(shot(), draft, engine);
    expect(values).toEqual({
      adapter: 'turbo_4step',
      steps: 4,
      strength: 1,
      canvas: { kind: 'trained' },
      sampler: 'res_multistep',
      scheduler: 'simple',
      videoShift: null,
      audioShift: null,
      referenceSizing: null,
    });
    expect(engineDeltas(values, presetValues(draft, engine), null, engine)).toEqual([]);
  });

  it('names each field departed from, with what the preset had', () => {
    const standard = qualities[1] as QualityOption;
    const values = shotValues(shot({ quality: 'standard', lora: 'turbo_4step', steps: 6, loraStrength: 0.7, canvas: 'draft' }), standard, engine);
    expect(values).toMatchObject({ adapter: 'turbo_4step', steps: 6, strength: 0.7, canvas: { kind: 'draft' } });
    expect(engineDeltas(values, presetValues(standard, engine), 0.7, engine)).toEqual([
      { field: 'steps', was: '8' },
      { field: 'adapter', was: 'turbo_8step' },
      { field: 'strength', was: '1' },
      { field: 'canvas', was: 'trained' },
    ]);
  });

  it('does not count a strength that is the card default, or one with no adapter', () => {
    const draft = qualities[0] as QualityOption;
    const same = shotValues(shot({ lora: 'turbo_4step', steps: 4, loraStrength: 1 }), draft, engine);
    expect(engineDeltas(same, presetValues(draft, engine), 1, engine)).toEqual([]);
    const best = qualities[2] as QualityOption;
    const none = shotValues(shot({ lora: null, steps: 20, loraStrength: 0.5 }), best, engine);
    expect(none.strength).toBeNull();
    expect(engineDeltas(none, presetValues(best, engine), 0.5, engine)).toEqual([]);
  });

  it('reads an exact size as a custom canvas', () => {
    const values = shotValues(shot({ lora: 'turbo_4step', steps: 4, size: '1024x576' }), qualities[0], engine);
    expect(values.canvas).toEqual({ kind: 'custom', width: 1024, height: 576 });
    expect(engineDeltas(values, presetValues(qualities[0] as QualityOption, engine), null, engine)).toEqual([{ field: 'canvas', was: 'trained' }]);
  });
});

/** The same card as a host that publishes its engine settings reports it. */
const published: CardEngine = {
  ...engine,
  adapters: [
    { name: 'turbo_4step', steps: 4, strength: 1, modes: ['t2va', 'fl2va'], video_shift: 6, audio_shift: null },
    { name: 'turbo_8step', steps: 8, strength: 0.9, modes: ['t2va', 'fl2va'] },
    { name: 'turbo_ref', steps: 4, strength: null, modes: ['ref2va'] },
  ],
  samplers: ['res_multistep', 'euler', 'heun'],
  default_sampler: 'res_multistep',
  schedulers: ['simple', 'beta', 'karras'],
  default_scheduler: 'simple',
  video_shift: 12,
  audio_shift: 3,
  shift_bounds: [0.01, 100],
  reference_fidelities: ['match', 'max'],
  default_reference_fidelity: 'match',
};

describe('the engine settings beyond the preset', () => {
  it('starts from the engine defaults, the shifts following the adapter', () => {
    const draft = qualities[0] as QualityOption;
    const values = shotValues(shot(), draft, published);
    expect(values).toMatchObject({ sampler: 'res_multistep', scheduler: 'simple', videoShift: 6, audioShift: 3, referenceSizing: null });
    expect(engineDeltas(values, presetValues(draft, published), null, published)).toEqual([]);
    expect([shiftSource(published, 'turbo_4step', 'video'), shiftSource(published, 'turbo_4step', 'audio')]).toEqual(['adapter', 'card']);
    expect(shiftSource(engine, 'turbo_4step', 'video')).toBe('model');
  });

  it('names a changed sampler, schedule and shift, with what the preset had', () => {
    const draft = qualities[0] as QualityOption;
    const changed = shot({ quality: 'draft', lora: 'turbo_4step', steps: 4, sampler: 'heun', scheduler: 'karras', videoShift: 9, audioShift: 3 });
    const values = shotValues(changed, draft, published);
    expect(engineDeltas(values, presetValues(draft, published), null, published, { video: 9, audio: 3 })).toEqual([
      { field: 'sampler', was: 'res_multistep' },
      { field: 'scheduler', was: 'simple' },
      // The audio shift the shot set is the one the card gives: no change.
      { field: 'videoShift', was: '6' },
    ]);
  });

  it('moves the shifts with a changed adapter as part of that change', () => {
    const draft = qualities[0] as QualityOption;
    const values = shotValues(shot({ quality: 'draft', lora: 'turbo_8step', steps: 8 }), draft, published);
    expect(values.videoShift).toBe(12);
    expect(adapterShift(published, 'turbo_8step', 'video')).toBe(12);
    const deltas = engineDeltas(values, presetValues(draft, published), null, published);
    expect(deltas.map((delta) => delta.field)).toEqual(['steps', 'adapter']);
  });

  it('sizes references only on a reference render', () => {
    const draft = qualities[0] as QualityOption;
    expect(shotValues(shot({ referenceFidelity: 'max' }), draft, published, 't2va').referenceSizing).toBeNull();
    const reference = shotValues(shot({ referenceFidelity: 'max' }), draft, published, 'ref2va');
    expect(reference.referenceSizing).toBe('max');
    expect(engineDeltas(reference, presetValues(draft, published, 'ref2va'), null, published)).toContainEqual({ field: 'referenceSizing', was: 'match' });
  });
});

describe('the canvas', () => {
  it('fits a ratio as the planner does, the budget included', () => {
    // The Python planner's own figures for the H3 card.
    expect(fitCanvas('16:9', 768, engine)).toEqual({ width: 1344, height: 768 });
    expect(fitCanvas('16:9', 480, engine)).toEqual({ width: 864, height: 480 });
    expect(fitCanvas('9:16', 480, engine)).toEqual({ width: 480, height: 864 });
    expect(fitCanvas('1:1', 768, engine)).toEqual({ width: 768, height: 768 });
    expect(canvasSize({ kind: 'draft' }, '16:9', engine)).toEqual({ width: 864, height: 480 });
    expect(canvasSize({ kind: 'custom', width: 640, height: 352 }, '16:9', engine)).toEqual({ width: 640, height: 352 });
  });

  it('keeps a shape when an exact size is let go', () => {
    expect(ratioOfSize('1344x768')).toBe('7:4');
    expect(ratioOfSize('bogus')).toBeNull();
    expect(shotRatio(null, '1344x768', null)).toBe('7:4');
    expect(shotRatio('16:9', null, null)).toBe('16:9');
    expect(shotRatio(null, null, null)).toBe('1:1');
  });

  it('snaps an exact size to the multiple and refuses what the card cannot take', () => {
    expect(snapCanvas(1000, 560, engine)).toEqual({ width: 992, height: 576 });
    expect(snapCanvas(2048, 2048, engine)).toEqual({ error: "over the card's 1.03 MP budget" });
    expect(snapCanvas(Number.NaN, 480, engine)).toEqual({ error: 'both edges must be positive numbers' });
  });
});

describe('the estimate', () => {
  const square = { width: 768, height: 768 };
  const learned = engine.speed ?? { host: '', renders: 1, points: [], start_seconds: 0, tail_seconds: 0, grow_exponent: 1.5, shrink_exponent: 1 };

  it('counts each sampler as the engine evaluates it', () => {
    expect(modelPasses(engine, 'res_multistep', 4)).toBe(4);
    expect(modelPasses(engine, 'heun', 4)).toBe(7);
    expect(modelPasses(engine, 'heunpp2', 1)).toBe(1);
    expect(modelPasses(engine, 'heunpp2', 4)).toBe(9);
    expect(modelPasses(engine, 'euler', 4)).toBeNull();
  });

  it('reproduces the render it learned from', () => {
    expect(estimateSeconds(engine, { sampler: 'res_multistep', steps: 4, ...square, seconds: null })).toBe(52);
    expect(estimateSeconds(engine, { sampler: 'heun', steps: 4, ...square, seconds: 4 })).toBe(82);
  });

  it('interpolates between rendered canvases and scales beyond them', () => {
    const volume = 768 * 768 * 107;
    const speed = { ...learned, points: [{ volume, seconds_per_pass: 2, renders: 1 }, { volume: volume * 4, seconds_per_pass: 32, renders: 1 }] };
    expect(secondsPerPass(speed, volume * 2)).toBeCloseTo(8);
    expect(secondsPerPass(speed, volume * 16)).toBeCloseTo(32 * 4 ** 1.5);
    expect(secondsPerPass(speed, volume / 2)).toBeCloseTo(1);
  });

  it('moves with steps, canvas and clip length', () => {
    const trained = estimateSeconds(engine, { sampler: 'res_multistep', steps: 8, width: 1344, height: 768, seconds: null });
    const draft = estimateSeconds(engine, { sampler: 'res_multistep', steps: 8, width: 864, height: 480, seconds: null });
    const longer = estimateSeconds(engine, { sampler: 'res_multistep', steps: 8, width: 864, height: 480, seconds: 15 });
    expect(draft ?? 0).toBeLessThan(trained ?? 0);
    expect(longer ?? 0).toBeGreaterThan(draft ?? 0);
  });

  it('prices nothing before the host renders, or for a sampler it cannot count', () => {
    expect(estimateSeconds({ ...engine, speed: null }, { sampler: 'res_multistep', steps: 8, ...square, seconds: null })).toBeNull();
    expect(estimateSeconds(engine, { sampler: 'euler', steps: 8, ...square, seconds: null })).toBeNull();
    expect(estimateSeconds(undefined, { sampler: 'res_multistep', steps: 8, ...square, seconds: null })).toBeNull();
  });
});

describe('the mode and its adapters', () => {
  it('derives the mode as the planner does and lists that mode’s adapters', () => {
    expect(shotMode('auto', [], null)).toBe('t2va');
    expect(shotMode('auto', [{ role: 'first_frame', sha256: 'a', label: 'a', kind: 'image' }], null)).toBe('fl2va');
    expect(shotMode('auto', [{ role: 'reference', sha256: 'a', label: 'a', kind: 'image' }], null)).toBe('ref2va');
    expect(shotMode('fl2va', [], null)).toBe('fl2va');
    expect(adaptersFor(engine, 'ref2va').map((adapter) => adapter.name)).toEqual(['turbo_ref']);
    expect(adaptersFor(engine, 't2va').map((adapter) => adapter.name)).toEqual(['turbo_4step', 'turbo_8step']);
    expect(adaptersFor(undefined, 't2va')).toEqual([]);
  });
});
