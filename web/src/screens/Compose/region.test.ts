import { describe, expect, it, vi } from 'vitest';
import type { CardEngine, ReadinessReport, RenderPlan } from '../../api';
import { useComposerStore, useHistoryStore } from '../../state';
import { COALESCE_MS, GESTURE_MS } from '../../state/history';
import { shotMode } from '../../state/engine';
import { referenceRole } from './facts';
import { regionModel, regionOffered, regionWord, type RegionShot } from './region';

const TAKE = 'a'.repeat(64);
const MASK = 'b'.repeat(64);

const source = { role: 'source' as const, sha256: TAKE, label: 'take · seed 7', kind: 'video' as const };
const mask = { role: 'mask' as const, sha256: MASK, label: 'region · take · seed 7', kind: 'image' as const };

const engine = (over: Partial<CardEngine> = {}): CardEngine => ({
  model: 'h3',
  default_steps: 20,
  canvas_multiple: 32,
  trained_short_edge: 768,
  draft_short_edge: 480,
  default_seconds: 4,
  fps: 24,
  default_control_strength: 1,
  control_strength_bounds: [0, 10],
  default_control_window: [0, 1],
  ...over,
});

const report = (over: Partial<CardEngine> = {}): ReadinessReport => ({ ready: true, api_reachable: true, default_model: 'h3', engines: [engine(over)] });

const shot = (over: Partial<RegionShot> = {}): RegionShot => ({
  model: null,
  references: [source, mask],
  followStrength: null,
  followStart: null,
  followEnd: null,
  setFollow: vi.fn(),
  setRegion: vi.fn(),
  ...over,
});

describe('a region of a take', () => {
  it('reads the take it is painted on, and edits at the ControlNet’s defaults', () => {
    const model = regionModel(shot(), report(), null, (sha) => new URL(`http://127.0.0.1:1/s/t/media/assets/${sha}`));
    expect(model.active).toBe(true);
    expect(model.word).toBe('painted · take · seed 7');
    expect(model.editor?.mask?.toString()).toBe(`http://127.0.0.1:1/s/t/media/assets/${MASK}`);
    expect(model.editor?.defaultStrength).toBe(1);
    expect(model.editor?.shared).toBe(false);
    model.editor?.onStop();
    expect(model.editor === null ? null : 'stopped').toBe('stopped');
    const none = regionModel(shot({ references: [] }), report(), null, (sha) => new URL(`http://x/${sha}`));
    expect([none.active, none.word, none.editor]).toEqual([false, 'off', null]);
    expect(regionWord({ references: [mask] })).toBe('painted · region · take · seed 7');
  });

  it('is offered only where the host publishes a ControlNet for the take’s card and mode', () => {
    const t2va = { references: [] };
    expect(regionOffered(report(), t2va)).toBe(true);
    expect(regionOffered(report({ default_control_strength: null }), t2va)).toBe(false);
    expect(regionOffered(report({ default_control_strength: null, guides: [{ kind: 'pose', modes: ['t2va'] }] }), { ...t2va, model: 'h3' })).toBe(true);
    expect(regionOffered(report(), { ...t2va, model: 'another-card' })).toBe(false);
    // A guide for another mode proves no ControlNet for this take's.
    const refOnly = report({ default_control_strength: null, guides: [{ kind: 'pose', modes: ['ref2va'] }] });
    expect(regionOffered(refOnly, t2va)).toBe(false);
    expect(regionOffered(refOnly, { references: [{ role: 'reference', asset_sha256: TAKE }] })).toBe(true);
    expect(regionOffered(refOnly, { mode: 'ref2va', references: [] })).toBe(true);
    // A followed clip steers; it decides no mode.
    expect(regionOffered(refOnly, { references: [{ role: 'control', asset_sha256: TAKE }] })).toBe(false);
  });

  it('never decides the mode, and names its chips', () => {
    expect(shotMode('auto', [source, mask], null)).toBe('t2va');
    expect([referenceRole(mask), referenceRole(source)]).toEqual(['region', 'regenerates']);
  });
});

describe('the composer carries the region', () => {
  it('adds the mask and its take as one step, and lets them go together', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10000);
    const composer = useComposerStore.getState();
    composer.reset();
    useHistoryStore.getState().clear();
    composer.setPrompt('a fox, the sky now stormy');
    vi.setSystemTime(10000 + Math.max(GESTURE_MS, COALESCE_MS) + 1);
    const before = useHistoryStore.getState().past.length;
    composer.setRegion({ mask, source });
    expect(useHistoryStore.getState().past.length).toBe(before + 1);
    useHistoryStore.getState().undo();
    expect(useComposerStore.getState().references).toEqual([]);
    useHistoryStore.getState().redo();
    vi.useRealTimers();
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['source', 'mask']);
    // A newer region replaces the older one.
    composer.setRegion({ mask: { ...mask, sha256: 'c'.repeat(64) }, source });
    expect(useComposerStore.getState().references.map((reference) => reference.sha256)).toEqual([TAKE, 'c'.repeat(64)]);
    // Either chip takes the whole region with it.
    composer.removeReference(0);
    expect(useComposerStore.getState().references).toEqual([]);
    composer.setRegion({ mask, source });
    composer.setRegion(null);
    expect(useComposerStore.getState().references).toEqual([]);
  });

  it('sends the ControlNet settings beside a mask, and the guide kind only beside a followed clip', () => {
    const composer = useComposerStore.getState();
    composer.reset();
    composer.setPrompt('a fox');
    composer.setFollow({ followKind: 'edges', followStrength: 0.6, followEnd: 0.8 });
    composer.setRegion({ mask, source });
    const request = useComposerStore.getState().request();
    expect(request).toMatchObject({ control_strength: 0.6, control_end: 0.8 });
    expect(request.control_kind).toBeUndefined();
    expect(request.references).toEqual([
      { role: 'source', asset_sha256: TAKE },
      { role: 'mask', asset_sha256: MASK },
    ]);
    composer.addReference({ role: 'control', sha256: 'd'.repeat(64), label: 'dancer.mp4', kind: 'video' });
    expect(useComposerStore.getState().request().control_kind).toBe('edges');
  });

  it('loads a region take back with both halves', () => {
    const composer = useComposerStore.getState();
    composer.load(
      { prompt: 'a fox', references: [{ role: 'source', asset_sha256: TAKE }, { role: 'mask', asset_sha256: MASK }], control_end: 0.5 },
      [
        { sha256: TAKE, kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1, label: 'take · seed 7' },
        { sha256: MASK, kind: 'image', media_type: 'image/png', size_bytes: 1, added_at: 1, label: 'region · take · seed 7' },
      ],
    );
    const state = useComposerStore.getState();
    expect(state.references.map((reference) => [reference.role, reference.label])).toEqual([
      ['source', 'take · seed 7'],
      ['mask', 'region · take · seed 7'],
    ]);
    expect(state.followEnd).toBe(0.5);
  });
});

describe('the plan reads the region', () => {
  it('names the window it regenerates under', async () => {
    const { engineChain } = await import('../../graph/model');
    const plan = { plan_digest: 'p'.repeat(64), model: 'h3', display_name: 'MiniMax H3', mode: 't2va' as const, seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 20, adapter: null, adapter_strength: null, seed: 7, audio: true, control_kind: null, control_strength: null, control_start: 0, control_end: 0.5 } as RenderPlan;
    const document = { ...useComposerStore.getState(), references: [source, mask] };
    const chain = engineChain(document, plan);
    expect(chain.find((stage) => stage.id === 'region')).toEqual({ id: 'region', name: 'regenerates', value: 'the painted region · card strength · 0 → 0.5' });
    expect(chain.some((stage) => stage.id === 'follow')).toBe(false);
  });
});
