import { describe, expect, it, vi } from 'vitest';
import type { AssetRecord, CardEngine, ReadinessReport, RenderPlan } from '../../api';
import { useComposerStore } from '../../state';
import { shotMode } from '../../state/engine';
import { followMeta, followModel, followOffered, followWord, type FollowShot } from './follow';

const CLIP = 'a'.repeat(64);

const engine = (over: Partial<CardEngine> = {}): CardEngine => ({
  model: 'h3',
  default_steps: 20,
  canvas_multiple: 32,
  trained_short_edge: 768,
  draft_short_edge: 480,
  default_seconds: 4,
  fps: 24,
  guides: [
    { kind: 'pose', modes: ['t2va', 'fl2va'] },
    { kind: 'edges', modes: ['t2va'] },
  ],
  default_guide: 'pose',
  default_control_strength: 1,
  control_strength_bounds: [0, 10],
  default_control_window: [0, 1],
  ...over,
});

const report = (over: Partial<CardEngine> = {}): ReadinessReport => ({ ready: true, api_reachable: true, default_model: 'h3', engines: [engine(over)] });

const assets: AssetRecord[] = [
  { sha256: CLIP, kind: 'video', label: 'dancer.mp4', media_type: 'video/mp4', size_bytes: 1, added_at: 1 },
  { sha256: 'b'.repeat(64), kind: 'image', label: 'pose.png', media_type: 'image/png', size_bytes: 1, added_at: 1 },
  { sha256: 'c'.repeat(64), kind: 'audio', label: 'voice.wav', media_type: 'audio/wav', size_bytes: 1, added_at: 1 },
];

const shot = (over: Partial<FollowShot> = {}): FollowShot => ({
  model: null,
  mode: 'auto',
  references: [],
  followKind: null,
  followStrength: null,
  followStart: null,
  followEnd: null,
  addReference: vi.fn(),
  removeReference: vi.fn(),
  setFollow: vi.fn(),
  ...over,
});

const dancer = { role: 'control' as const, sha256: CLIP, label: 'dancer.mp4', kind: 'video' as const };
const following = [dancer];

describe('what a shot follows', () => {
  it('keeps Union clips in the LTX workflow instead of exposing H3 ControlNet', () => {
    const ltx = report({ family: 'ltx-2.5', union_control: true });
    const followed = shot({ references: following });
    expect(followOffered(followed, ltx, null)).toBe(false);
    expect(followModel(followed, ltx, assets, null)).toMatchObject({ offered: false, editor: null });
  });
  it('offers the card’s guides for the shot’s mode, with the card’s defaults', () => {
    const model = followModel(shot(), report(), assets, null);
    expect(model.offered).toBe(true);
    expect(model.word).toBe('off');
    expect(model.editor?.kinds).toEqual(['pose', 'edges']);
    expect(model.editor?.defaultKind).toBe('pose');
    expect(model.editor?.defaultStrength).toBe(1);
    // Audio cannot guide a render, so only clips and pictures are offered.
    expect(model.editor?.choices.map((choice) => choice.label)).toEqual(['dancer.mp4', 'pose.png']);
    // A first frame makes the shot fl2va, where the card derives only pose.
    const framed = followModel(shot({ references: [{ role: 'first_frame', sha256: 'b'.repeat(64), label: 'pose.png', kind: 'image' }] }), report(), assets, null);
    expect(framed.editor?.kinds).toEqual(['pose']);
  });

  it('reads the followed clip and its guide, the plan’s when there is one', () => {
    expect(followWord(shot({ references: following }), report(), null)).toBe('pose · dancer.mp4');
    expect(followWord(shot({ references: following, followKind: 'edges' }), report(), null)).toBe('edges · dancer.mp4');
    const plan = { control_kind: 'depth', control_strength: 0.8, control_start: 0, control_end: 0.5 } as RenderPlan;
    expect(followWord(shot({ references: following }), report(), plan)).toBe('depth · dancer.mp4');
    expect(followMeta(plan)).toBe('× 0.8 · 0 → 0.5');
  });

  it('defaults to the first guide the card derives when it cannot derive its own default', () => {
    // A host without the pose weights publishes edges alone and no default.
    const edgesOnly = report({ guides: [{ kind: 'edges', modes: ['t2va'] }], default_guide: null });
    expect(followModel(shot(), edgesOnly, assets, null).editor?.defaultKind).toBe('edges');
    expect(followWord(shot({ references: following }), edgesOnly, null)).toBe('edges · dancer.mp4');
    // A default the card derives only for other modes is not this shot's.
    const framed = shot({ references: [{ role: 'reference', sha256: 'b'.repeat(64), label: 'pose.png', kind: 'image' }] });
    expect(followModel(framed, report({ guides: [{ kind: 'pose', modes: ['t2va'] }, { kind: 'edges', modes: ['ref2va'] }] }), assets, null).editor?.defaultKind).toBe('edges');
  });

  it('is offered only where the card derives a guide, or a clip is already followed', () => {
    expect(followOffered(shot(), report({ guides: [] }), null)).toBe(false);
    expect(followOffered(shot({ references: following }), report({ guides: [] }), null)).toBe(true);
    const unsupported = followModel(shot(), { ready: true, api_reachable: true, default_model: 'h3', engines: [] }, assets, null);
    expect(unsupported.editor).toBeNull();
  });

  it('a followed clip never decides the mode', () => {
    expect(shotMode('auto', following, null)).toBe('t2va');
    expect(shotMode('auto', [...following, { role: 'reference', sha256: 'b'.repeat(64), label: 'x', kind: 'image' }], null)).toBe('ref2va');
  });
});

describe('the composer carries what the shot follows', () => {
  it('follows one clip, and sends the settings only beside it', () => {
    const composer = useComposerStore.getState();
    composer.reset();
    composer.setPrompt('a fox dances');
    composer.setFollow({ followKind: 'edges', followStrength: 0.6, followEnd: 0.5 });
    // Without a clip the settings stay in the draft but are not sent.
    expect(useComposerStore.getState().request().control_kind).toBeUndefined();
    composer.addReference(dancer);
    composer.addReference({ role: 'control', sha256: 'b'.repeat(64), label: 'pose.png', kind: 'image' });
    const state = useComposerStore.getState();
    expect(state.references.filter((reference) => reference.role === 'control').map((reference) => reference.label)).toEqual(['pose.png']);
    expect(state.request()).toMatchObject({ control_kind: 'edges', control_strength: 0.6, control_end: 0.5 });
    expect(state.request().control_start).toBeUndefined();
  });

  it('loads a guided take back with its settings', () => {
    const composer = useComposerStore.getState();
    composer.load(
      {
        prompt: 'a fox',
        references: [{ role: 'control', asset_sha256: CLIP }],
        control_kind: 'depth',
        control_strength: 0.7,
        control_start: 0.1,
        control_end: 0.9,
      },
      assets,
    );
    const state = useComposerStore.getState();
    expect([state.followKind, state.followStrength, state.followStart, state.followEnd]).toEqual(['depth', 0.7, 0.1, 0.9]);
    expect(state.references[0]).toMatchObject({ role: 'control', label: 'dancer.mp4', kind: 'video' });
  });
});
