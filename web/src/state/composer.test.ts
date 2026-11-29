import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../api/instance';
import type { AssetRecord, RenderPlan, StudioClient } from '../api';
import { referenceLabel, sourceFit, useComposerStore, wireReference } from './composer';
import { useRenderStore } from './operations';
import { useNoticesStore } from './notices';
import { useReadinessStore } from './readiness';
import { useAssetsStore } from './assets';
import { useMotionPathsStore } from './motion-paths';

const plan: RenderPlan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6' };

const assets: AssetRecord[] = [{ sha256: 'a'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 1, added_at: 1, label: 'dawn.png' }];

describe('composer store', () => {
  it('resets an out-of-range length on model selection and preserves valid lengths', () => {
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, engines: [{ model: 'h3', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, min_seconds: 4, max_seconds: 15 }] } });
    const store = useComposerStore.getState();
    store.setSeconds(2); store.setModel('h3');
    expect(useComposerStore.getState().seconds).toBeNull();
    store.setSeconds(8); store.setModel('h3');
    expect(useComposerStore.getState().seconds).toBe(8);
    store.load({ prompt: 'a fox', model: 'h3', seconds: 2 }, []);
    expect(useComposerStore.getState().request().seconds).toBe(2);
    useReadinessStore.setState({ report: null });
  });
  it('keeps the whole shot when the selected model is chosen again', () => {
    const store = useComposerStore.getState();
    const request = { prompt: 'a fox', model: 'ltx', pipeline: 'retake' as const, editing: { operation: 'retake' as const, start_seconds: 0, end_seconds: 1, regenerate_audio: false }, size: '512x512' };
    store.load(request, []);
    store.setModel('ltx');
    expect(useComposerStore.getState().request()).toMatchObject(request);
  });
  it('lets the Graph unpin the default card without resetting the shot', () => {
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'ltx' } });
    const store = useComposerStore.getState();
    const request = { prompt: 'a fox', model: 'ltx', pipeline: 'retake' as const, editing: { operation: 'retake' as const, start_seconds: 0, end_seconds: 1, regenerate_audio: false }, size: '512x512' };
    store.load(request, []);
    // Choosing Auto on the default card follows the fleet's default again.
    store.setModel(null);
    expect(useComposerStore.getState().model).toBeNull();
    expect(useComposerStore.getState().request().model).toBeUndefined();
    expect(useComposerStore.getState().request().editing).toEqual(request.editing);
    useReadinessStore.setState({ report: null });
  });
  it('sets aside what the new model cannot use, and Undo brings the shot back', () => {
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, engines: [{ model: 'ltx', family: 'ltx-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }] } });
    useNoticesStore.setState({ notices: [] });
    const store = useComposerStore.getState();
    store.load({ prompt: 'a fox', model: 'minimax/h3', references: [{ role: 'first_frame', asset_sha256: 'a'.repeat(64) }, { role: 'reference', asset_sha256: 'b'.repeat(64) }, { role: 'control', asset_sha256: 'c'.repeat(64) }] }, []);
    store.setModel('ltx');
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['first_frame']);
    const notice = useNoticesStore.getState().notices.at(-1);
    expect(notice?.title).toBe('Set aside 2 attachments the new model cannot use');
    notice?.onAction?.();
    expect(useComposerStore.getState().model).toBe('minimax/h3');
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['first_frame', 'reference', 'control']);
    useReadinessStore.setState({ report: null });
  });
  it('knows an LTX card the bounded report leaves out by its id', () => {
    // The selected card's facts arrive only with the next refresh.
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, engines: [{ model: 'minimax/h3', family: 'minimax-h3', default_steps: 4, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24 }] } });
    useNoticesStore.setState({ notices: [] });
    const store = useComposerStore.getState();
    store.load({ prompt: 'a fox', model: 'minimax/h3', references: [{ role: 'first_frame', asset_sha256: 'a'.repeat(64) }, { role: 'reference', asset_sha256: 'b'.repeat(64) }] }, []);
    store.setModel('lightricks/ltx-2.5-dfr-comfy');
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['first_frame']);
    expect(useNoticesStore.getState().notices.at(-1)?.title).toBe('Set aside 1 attachment the new model cannot use');
    useReadinessStore.setState({ report: null });
  });
  it('round trips workflow inputs and resets them on an explicit model change', () => {
    const store = useComposerStore.getState();
    const request = { prompt: 'a fox', model: 'ltx', pipeline: 'retake' as const, editing: { operation: 'retake' as const, start_seconds: 0, end_seconds: 1, regenerate_audio: false }, size: '512x512' };
    store.load(request, []);
    expect(useComposerStore.getState().request()).toMatchObject(request);
    store.setModel('minimax/h3');
    expect(useComposerStore.getState().workflow).toEqual({});
    expect(useComposerStore.getState().request().editing).toBeUndefined();
  });
  it.each(['minimax/h3', 'ltx-distilled'])('detaches Motion paths when changing to %s and retains the library asset', (model) => {
    const path: AssetRecord = { sha256: 'c'.repeat(64), kind: 'data', media_type: 'application/json', size_bytes: 128, added_at: 1, label: 'saved-path.json' };
    useAssetsStore.setState({ assets: [...assets, path], count: 2 });
    const store = useComposerStore.getState();
    store.load({ prompt: 'a fox', model: 'ltx-motion', pipeline: 'motion_tracks', motion_tracks: { adapter_strength: 1, guide_strength: 1 }, references: [{ role: 'first_frame', asset_sha256: 'a'.repeat(64) }, { role: 'motion_tracks', asset_sha256: path.sha256 }] }, [...assets, path]);
    useMotionPathsStore.getState().add();
    store.setModel(model);
    const state = useComposerStore.getState();
    expect(state.references.map((reference) => reference.role)).toEqual(['first_frame']);
    expect(state.request().references).toEqual([{ role: 'first_frame', asset_sha256: 'a'.repeat(64) }]);
    expect(state.workflow).toEqual({});
    expect(state.request().motion_tracks).toBeUndefined();
    expect(useMotionPathsStore.getState().paths).toEqual([]);
    expect(useAssetsStore.getState().assets).toEqual([...assets, path]);
    useAssetsStore.setState({ assets: [], count: 0 });
  });
  it('round trips Union history and replaces incompatible sources without sending H3 settings', () => {
    const store = useComposerStore.getState();
    const clip: AssetRecord = { sha256: 'b'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 2, added_at: 1, label: 'guide.mp4' };
    const union = { guide: 'pose' as const, preprocessed: true, adapter_strength: 0.5, guide_strength: 0.7 };
    store.load({ prompt: 'a fox', model: 'ltx', pipeline: 'distilled_two_stage', union_control: union, references: [{ role: 'control', asset_sha256: clip.sha256 }, { role: 'first_frame', asset_sha256: 'a'.repeat(64) }] }, [...assets, clip]);
    store.setFollow({ followKind: 'depth', followStrength: 2, followStart: 0.2, followEnd: 0.8 });
    expect(useComposerStore.getState().request()).toMatchObject({ union_control: union });
    const request = useComposerStore.getState().request();
    expect([request.control_kind, request.control_strength, request.control_start, request.control_end]).toEqual([undefined, undefined, undefined, undefined]);
    store.setWorkflowSource('control', { ...clip, sha256: 'c'.repeat(64) });
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['first_frame', 'control']);
    store.setWorkflowSource('control', null);
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['first_frame']);
  });
  const client = { plan: vi.fn(), render: { start: vi.fn() }, readiness: vi.fn().mockResolvedValue({ ready: true, api_reachable: true }) };
  beforeEach(() => {
    useComposerStore.getState().reset();
    useRenderStore.setState({ rows: [] });
    client.plan.mockReset();
    client.render.start.mockReset();
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('builds the request from the set fields only and wires references by role', () => {
    const store = useComposerStore.getState();
    store.setPrompt('a red fox');
    store.setSeconds(4);
    store.setAspect('9:16');
    store.setSteps(4);
    store.addReference({ role: 'first_frame', sha256: 'a'.repeat(64), label: 'dawn.png', kind: 'image' });
    store.addReference({ role: 'keyframe', sha256: 'b'.repeat(64), label: 'mid.png', kind: 'image', at: 2 });
    expect(useComposerStore.getState().request()).toEqual({
      prompt: 'a red fox',
      audio: true,
      references: [
        { role: 'first_frame', asset_sha256: 'a'.repeat(64) },
        { role: 'keyframe', asset_sha256: 'b'.repeat(64), at_seconds: 2 },
      ],
      seconds: 4,
      aspect_ratio: '9:16',
      steps: 4,
    });
    useComposerStore.getState().setSize('1024x768');
    expect(useComposerStore.getState().request().size).toBe('1024x768');
    expect(useComposerStore.getState().request().aspect_ratio).toBeUndefined();
    expect(wireReference({ role: 'reference', sha256: 'c'.repeat(64), label: 'x', kind: 'audio', at: 3 })).toEqual({ role: 'reference', asset_sha256: 'c'.repeat(64) });
  });

  it('sends the engine settings a shot changed, and a preset clears them', () => {
    const store = useComposerStore.getState();
    store.setPrompt('a red fox');
    store.setEngine({ sampler: 'heun', scheduler: 'karras', videoShift: 9, audioShift: 2, referenceFidelity: 'max' });
    expect(useComposerStore.getState().request()).toMatchObject({ sampler: 'heun', scheduler: 'karras', video_shift: 9, audio_shift: 2 });
    useComposerStore.getState().applyQuality({ model: 'h3', name: 'draft', title: 'Draft', adapter: 'turbo_4step', steps: 4, note: '' });
    const cleared = useComposerStore.getState().request();
    expect([cleared.sampler, cleared.scheduler, cleared.video_shift, cleared.audio_shift, cleared.reference_fidelity]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('clears stale sampler and steps atomically when a workflow changes', () => {
    const store = useComposerStore.getState();
    store.setWorkflow({ pipeline: 'dev_two_stage' });
    store.setSteps(30);
    store.setEngine({ sampler: 'euler', scheduler: 'old' });
    store.setWorkflow({ pipeline: 'hq_two_stage' });
    expect(useComposerStore.getState()).toMatchObject({ steps: null, sampler: null, scheduler: null, workflow: { pipeline: 'hq_two_stage' } });
    store.setSteps(12);
    store.setWorkflow({ pipeline: 'hq_two_stage', negative_prompt: 'blur' });
    expect(useComposerStore.getState().steps).toBe(12);
  });

  it('sends reference sizing only while the shot is a reference render', () => {
    const store = useComposerStore.getState();
    store.setPrompt('a red fox');
    store.setEngine({ referenceFidelity: 'max' });
    // No reference: the sizing stays in the draft but is not sent.
    expect(useComposerStore.getState().request().reference_fidelity).toBeUndefined();
    store.addReference({ role: 'reference', sha256: 'c'.repeat(64), label: 'face.png', kind: 'image' });
    expect(useComposerStore.getState().request().reference_fidelity).toBe('max');
  });

  it('keeps one first frame, one last frame and one keyframe per time', () => {
    const store = useComposerStore.getState();
    store.addReference({ role: 'first_frame', sha256: 'a'.repeat(64), label: 'a', kind: 'image' });
    store.addReference({ role: 'first_frame', sha256: 'b'.repeat(64), label: 'b', kind: 'image' });
    store.addReference({ role: 'keyframe', sha256: 'c'.repeat(64), label: 'c', kind: 'image', at: 2 });
    store.addReference({ role: 'keyframe', sha256: 'd'.repeat(64), label: 'd', kind: 'image', at: 2 });
    store.addReference({ role: 'keyframe', sha256: 'e'.repeat(64), label: 'e', kind: 'image', at: 3 });
    expect(useComposerStore.getState().references.map((reference) => reference.label)).toEqual(['b', 'd', 'e']);
    useComposerStore.getState().removeReference(0);
    expect(useComposerStore.getState().references.map((reference) => reference.label)).toEqual(['d', 'e']);
  });

  it('plans, writes the chosen seed back, and clears the plan on any edit', async () => {
    client.plan.mockResolvedValue(plan);
    useComposerStore.getState().setPrompt('a red fox');
    const reviewed = await useComposerStore.getState().review();
    expect(reviewed?.plan_digest).toBe(plan.plan_digest);
    expect(useComposerStore.getState().seed).toBe(7);
    expect(useComposerStore.getState().plan).not.toBeNull();
    useComposerStore.getState().setSteps(8);
    expect(useComposerStore.getState().plan).toBeNull();
    client.plan.mockRejectedValueOnce(new Error('the request is not valid'));
    expect(await useComposerStore.getState().review()).toBeNull();
    expect(useComposerStore.getState().error).toBe('the request is not valid');
  });

  it('takes the quality the planner chose when the shot carried another card\'s', async () => {
    // The keyframe card's turbo adapter, kept when a reference is attached.
    useComposerStore.getState().setLora('turbo_fl2v_4step_768p');
    useComposerStore.getState().setSteps(4);
    useComposerStore.getState().setLoraStrength(0.6);
    client.plan.mockResolvedValue({ ...plan, mode: 'ref2va', adapter: 'turbo_ref2v_4step', steps: 4, warnings: ['turbo_fl2v_4step_768p is not offered for ref2va on minimax/h3-ref; rendering with turbo_ref2v_4step (4 steps) instead'] });
    await useComposerStore.getState().review();
    expect(useComposerStore.getState().lora).toBe('turbo_ref2v_4step');
    expect(useComposerStore.getState().steps).toBe(4);
    // The strength set for the dropped adapter goes with it.
    expect(useComposerStore.getState().loraStrength).toBeNull();
    // Taking the plan's quality is not an edit: the reviewed plan stands.
    expect(useComposerStore.getState().plan?.adapter).toBe('turbo_ref2v_4step');
    expect(useComposerStore.getState().request().lora).toBe('turbo_ref2v_4step');
    // An automatic quality stays automatic whatever the planner picked.
    useComposerStore.getState().setLora(null);
    useComposerStore.getState().setSteps(null);
    client.plan.mockResolvedValue({ ...plan, adapter: 'turbo_fl2v_8step', steps: 8 });
    await useComposerStore.getState().review();
    expect(useComposerStore.getState().lora).toBeNull();
    expect(useComposerStore.getState().steps).toBeNull();
    expect(useComposerStore.getState().plan?.steps).toBe(8);
  });

  it('refuses to render without a plan or a host, and starts the reviewed plan otherwise', async () => {
    useComposerStore.getState().setPrompt('a red fox');
    expect(await useComposerStore.getState().render()).toEqual([]);
    expect(useComposerStore.getState().error).toBe('plan the shot first');
    client.plan.mockResolvedValue({ ...plan, render_host: null });
    await useComposerStore.getState().review();
    expect(await useComposerStore.getState().render()).toEqual([]);
    expect(useComposerStore.getState().error).toBe('the model is not placed on any node');
    client.plan.mockResolvedValue(plan);
    await useComposerStore.getState().review();
    client.render.start.mockResolvedValue({ operation_id: 'r1', state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    expect(await useComposerStore.getState().render()).toEqual(['r1']);
    const sent = client.render.start.mock.calls[0]?.[0] as { plan_digest?: string; seed?: number; batch?: string };
    expect(sent.plan_digest).toBe(plan.plan_digest);
    expect(sent.seed).toBe(7);
    expect(sent.batch).toBeUndefined();
    // The next take gets a fresh seed unless it is held.
    expect(useComposerStore.getState().seed).toBeNull();
    expect(useComposerStore.getState().plan).toBeNull();
  });

  it('loads a recorded request back, naming references from the library', () => {
    useComposerStore.getState().load(
      { prompt: 'again', mode: 'fl2va', seconds: 6, aspect_ratio: '1:1', steps: 8, seed: 41, audio: false, references: [{ role: 'first_frame', asset_sha256: 'a'.repeat(64) }, { role: 'keyframe', asset_sha256: 'z'.repeat(64), at_seconds: 2 }] },
      assets,
    );
    const state = useComposerStore.getState();
    expect(state.prompt).toBe('again');
    expect(state.mode).toBe('fl2va');
    expect(state.aspect).toBe('1:1');
    expect(state.seed).toBe(41);
    expect(state.seedLocked).toBe(true);
    expect(state.audio).toBe(false);
    expect(state.references).toEqual([
      { role: 'first_frame', sha256: 'a'.repeat(64), label: 'dawn.png', kind: 'image' },
      { role: 'keyframe', sha256: 'z'.repeat(64), label: 'zzzzzzzzzz', kind: 'image', at: 2, missing: true },
    ]);
    expect(referenceLabel('a'.repeat(64), assets)).toEqual({ label: 'dawn.png', kind: 'image', missing: false });
  });

  it('drops every reference to a deleted asset and clears the plan', async () => {
    client.plan.mockResolvedValue(plan);
    useComposerStore.getState().setPrompt('x');
    useComposerStore.getState().addReference({ role: 'first_frame', sha256: 'a'.repeat(64), label: 'a', kind: 'image' });
    useComposerStore.getState().addReference({ role: 'reference', sha256: 'b'.repeat(64), label: 'b', kind: 'image' });
    await useComposerStore.getState().review();
    useComposerStore.getState().dropAsset('a'.repeat(64));
    expect(useComposerStore.getState().references.map((reference) => reference.label)).toEqual(['b']);
    expect(useComposerStore.getState().plan).toBeNull();
  });

  it('lets a whole region go when either half leaves the library', () => {
    const source = { role: 'source' as const, sha256: 'c'.repeat(64), label: 'take', kind: 'video' as const };
    const mask = { role: 'mask' as const, sha256: 'd'.repeat(64), label: 'region · take', kind: 'image' as const };
    for (const gone of [mask.sha256, source.sha256]) {
      useComposerStore.getState().reset();
      useComposerStore.getState().addReference({ role: 'reference', sha256: 'b'.repeat(64), label: 'b', kind: 'image' });
      useComposerStore.getState().setRegion({ mask, source });
      useComposerStore.getState().dropAsset(gone);
      expect(useComposerStore.getState().references.map((reference) => reference.label)).toEqual(['b']);
    }
  });

  it('drops a review that lands after the shot changed', async () => {
    let answer: (plan: RenderPlan) => void = () => undefined;
    client.plan.mockImplementation(() => new Promise<RenderPlan>((resolve) => { answer = resolve; }));
    useComposerStore.getState().setPrompt('a red fox');
    const pending = useComposerStore.getState().review();
    useComposerStore.getState().setPrompt('a red fox at dawn');
    answer(plan);
    expect(await pending).toBeNull();
    expect(useComposerStore.getState().plan).toBeNull();
    expect(useComposerStore.getState().seed).toBeNull();
    expect(useComposerStore.getState().planning).toBe(false);
  });

  it('keeps a ratio the picker does not offer', () => {
    useComposerStore.getState().load({ prompt: 'wide', aspect_ratio: '21:9' }, assets);
    expect(useComposerStore.getState().aspect).toBe('21:9');
    expect(useComposerStore.getState().presetAspect()).toBeNull();
    expect(useComposerStore.getState().request().aspect_ratio).toBe('21:9');
    useComposerStore.getState().setAspect('9:16');
    expect(useComposerStore.getState().presetAspect()).toBe('9:16');
  });

  it('moves the revision on a load so an older review cannot land', async () => {
    let answer: (plan: RenderPlan) => void = () => undefined;
    client.plan.mockImplementation(() => new Promise<RenderPlan>((resolve) => { answer = resolve; }));
    useComposerStore.getState().load({ prompt: 'first' }, assets);
    const pending = useComposerStore.getState().review();
    useComposerStore.getState().load({ prompt: 'second' }, assets);
    answer(plan);
    expect(await pending).toBeNull();
    expect(useComposerStore.getState().plan).toBeNull();
  });

  it('drops a refusal that lands after the shot changed', async () => {
    let fail: (error: Error) => void = () => undefined;
    client.plan.mockImplementation(() => new Promise<RenderPlan>((_, reject) => { fail = reject; }));
    useComposerStore.getState().setPrompt('first');
    const pending = useComposerStore.getState().review();
    useComposerStore.getState().setPrompt('second');
    fail(new Error('the request is not valid'));
    expect(await pending).toBeNull();
    expect(useComposerStore.getState().error).toBeNull();
    expect(useComposerStore.getState().planning).toBe(false);
  });

  it('leaves a seed entered during a launch alone', async () => {
    client.plan.mockResolvedValue(plan);
    useComposerStore.getState().setPrompt('x');
    await useComposerStore.getState().review();
    let answer: (row: unknown) => void = () => undefined;
    client.render.start.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const launching = useComposerStore.getState().render();
    useComposerStore.getState().setSeed(4242);
    answer({ operation_id: 'r1', state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    expect(await launching).toEqual(['r1']);
    expect(useComposerStore.getState().seed).toBe(4242);
  });

  it('carries the model and the adapter strength through the request and a load', () => {
    const store = useComposerStore.getState();
    store.setPrompt('x');
    useComposerStore.setState({ plan });
    store.setModel('minimax/h3-bf16');
    expect(useComposerStore.getState().plan).toBeNull();
    store.setLoraStrength(0.6);
    expect(useComposerStore.getState().request()).toMatchObject({ model: 'minimax/h3-bf16', lora_strength: 0.6 });
    store.setModel(null);
    store.setLoraStrength(null);
    expect(useComposerStore.getState().request().model).toBeUndefined();
    expect(useComposerStore.getState().request().lora_strength).toBeUndefined();
    useComposerStore.getState().load({ prompt: 'again', model: 'minimax/h3-int8', lora: 'turbo', lora_strength: 0.8 }, assets);
    expect(useComposerStore.getState().request()).toMatchObject({ model: 'minimax/h3-int8', lora: 'turbo', lora_strength: 0.8 });
  });

  it('moves the revision on a reset so an older review cannot land on the next shot', async () => {
    let answer: (value: RenderPlan) => void = () => undefined;
    client.plan.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    useComposerStore.getState().setPrompt('first');
    const review = useComposerStore.getState().review();
    useComposerStore.getState().reset();
    useComposerStore.getState().setPrompt('second');
    answer(plan);
    await review;
    expect(useComposerStore.getState().plan).toBeNull();
    expect(useComposerStore.getState().seed).toBeNull();
  });

  it('applies a preset as one edit that clears every engine-tier change and keeps the shape', () => {
    const store = useComposerStore.getState();
    store.load({ prompt: 'a fox', size: '1344x768', lora: 'turbo_4step', steps: 6, lora_strength: 0.7 }, []);
    const before = useComposerStore.getState().revision;
    useComposerStore.getState().applyQuality({ model: 'h3', name: 'standard', title: 'Standard', adapter: 'turbo_8step', steps: 8, note: '' });
    const after = useComposerStore.getState();
    expect(after).toMatchObject({ quality: 'standard', lora: 'turbo_8step', steps: 8, loraStrength: null, canvas: null, size: null, aspect: '7:4' });
    // One click, one edit: one revision and one undo step.
    expect(after.revision).toBe(before + 1);
    expect(after.request()).toMatchObject({ aspect_ratio: '7:4', lora: 'turbo_8step', steps: 8 });
  });

  it('sends a draft canvas only without an exact size, and reads it back on a load', () => {
    const store = useComposerStore.getState();
    store.setPrompt('a fox');
    store.setAspect('16:9');
    store.setEngine({ quality: 'draft', lora: 'turbo_4step', steps: 4, canvas: 'draft' });
    expect(useComposerStore.getState().request()).toMatchObject({ aspect_ratio: '16:9', canvas: 'draft', lora: 'turbo_4step', steps: 4 });
    // An exact size is the whole canvas; the child refuses both together.
    useComposerStore.getState().setEngine({ size: '1024x576' });
    expect(useComposerStore.getState().request().canvas).toBeUndefined();
    useComposerStore.getState().load({ prompt: 'a fox', aspect_ratio: '16:9', canvas: 'draft' }, []);
    expect(useComposerStore.getState()).toMatchObject({ canvas: 'draft', quality: null });
    // A draft follows the shape it is given.
    useComposerStore.getState().setAspect('9:16');
    expect(useComposerStore.getState().request()).toMatchObject({ aspect_ratio: '9:16', canvas: 'draft' });
  });

  it('keeps the shot as written across a reload, and never a reviewed plan', async () => {
    const store = useComposerStore.getState();
    store.setPrompt('a red fox at dawn');
    store.setSeconds(6);
    store.addReference({ role: 'first_frame', sha256: 'a'.repeat(64), label: 'dawn.png', kind: 'image' });
    client.plan.mockResolvedValue(plan);
    await useComposerStore.getState().review();
    expect(useComposerStore.getState().plan).not.toBeNull();
    const kept = JSON.parse(localStorage.getItem('skulk-studio-draft') ?? '{}') as { state: Record<string, unknown> };
    expect(kept.state.prompt).toBe('a red fox at dawn');
    expect(kept.state.seconds).toBe(6);
    expect((kept.state.references as unknown[]).length).toBe(1);
    // The plan binds a digest against the fleet as it was; it is planned again.
    expect(kept.state.plan).toBeUndefined();
    expect(kept.state.planning).toBeUndefined();
  });

  it('fits the shot to a chosen source clip from its facts', () => {
    const report = { ready: true, api_reachable: true, default_model: 'ltx', engines: [{ model: 'ltx', family: 'ltx-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }] };
    const clip: AssetRecord = { sha256: 'c'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1, width: 640, height: 384, fps: 24, frame_count: 73, seconds: 3.042 };
    const retake = { editing: { operation: 'retake' as const, start_seconds: 0, end_seconds: 1 } };
    // A retake renders the whole clip at its own size.
    expect(sourceFit(clip, retake, null, report, null)).toEqual({ seconds: 3, size: '640x384', aspect: null });
    // An extension renders past it, at its size.
    expect(sourceFit(clip, { editing: { operation: 'extend' as const } }, 2, report, null)).toEqual({ seconds: 4, size: '640x384', aspect: null });
    expect(sourceFit(clip, { editing: { operation: 'extend' as const } }, 6, report, null)).toEqual({ size: '640x384', aspect: null });
    // A clip off the 64-pixel grid, or of a length no whole second renders, is left for the plan to explain.
    expect(sourceFit({ ...clip, width: 640, height: 360, frame_count: 33 }, retake, null, report, null)).toEqual({});
    // Inpainting covers the clip's length and keeps its own frame.
    expect(sourceFit(clip, { inpainting: { left: 0, top: 0 } }, null, report, null)).toEqual({ seconds: 3 });
  });

  it('refuses empty scene prompts on the page, without asking the child', async () => {
    const plan = vi.fn();
    setClient({ plan } as unknown as StudioClient);
    useComposerStore.getState().load({ prompt: 'a fox', model: 'ltx', prompt_relay: { segments: [{ prompt: 'walking', length: 1 }, { prompt: '', length: 1 }] } }, []);
    await useComposerStore.getState().review();
    expect(useComposerStore.getState().error).toBe('Write a prompt for every scene, or remove the empty ones');
    expect(plan).not.toHaveBeenCalled();
    setClient(null);
  });

  it('keeps an LTX inpainting source when its mask leaves the library', () => {
    const store = useComposerStore.getState();
    store.load({ prompt: 'a fox', model: 'ltx', pipeline: 'inpaint', inpainting: { left: 0, top: 0 }, references: [{ role: 'source', asset_sha256: 'a'.repeat(64) }, { role: 'mask', asset_sha256: 'b'.repeat(64) }] }, []);
    store.dropAsset('b'.repeat(64));
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['source']);
  });

  it('fits a kept source again when a retake becomes an extension', () => {
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'ltx', engines: [{ model: 'ltx', family: 'ltx-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }] } });
    const clip: AssetRecord = { sha256: 'c'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1, width: 512, height: 512, fps: 24, frame_count: 73, seconds: 3.042 };
    useAssetsStore.setState({ assets: [clip] });
    const store = useComposerStore.getState();
    store.load({ prompt: 'a fox', model: 'ltx', pipeline: 'retake', editing: { operation: 'retake', start_seconds: 0, end_seconds: 1 }, seconds: 3, size: '512x512', references: [{ role: 'source', asset_sha256: clip.sha256 }] }, [clip]);
    store.setWorkflow({ pipeline: 'extend', editing: { operation: 'extend' } });
    // An extension must outlast its three-second source.
    expect(useComposerStore.getState().seconds).toBe(4);
    useReadinessStore.setState({ report: null });
  });
});
