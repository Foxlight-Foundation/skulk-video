import { useMotionPathsStore } from './motion-paths';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getClient } from '../api/instance';
import { StudioApiError, type AssetRecord, type ReadinessReport, type Reference, type RenderRequest } from '../api';
import type { ComposerState, DraftReference } from './composer.types';
import { isSteering, ratioOfSize } from './engine';
import { startSweep } from './launch';
import { randomSeed } from './sweeps';
import { useNoticesStore } from './notices';
import { useAssetsStore } from './assets';
import { isLtxCard, useReadinessStore } from './readiness';

const message = (error: unknown): string => (error instanceof StudioApiError || error instanceof Error ? error.message : 'the studio did not answer');

const defaults = {
  prompt: '',
  mode: 'auto' as const,
  seconds: null,
  aspect: null,
  size: null,
  steps: null,
  seed: null,
  seedLocked: false,
  lora: null,
  loraStrength: null,
  sampler: null,
  scheduler: null,
  videoShift: null,
  audioShift: null,
  referenceFidelity: null,
  followKind: null,
  followStrength: null,
  followStart: null,
  followEnd: null,
  quality: null,
  canvas: null,
  model: null,
  workflow: {},
  audio: true,
  takes: 1,
  revision: 0,
  references: [] as DraftReference[],
  plan: null,
  planning: false,
  error: null,
};

/** A reference as the child receives it: `at_seconds` only for a keyframe. */
export const wireReference = (reference: DraftReference): Reference =>
  reference.role === 'keyframe' && reference.at !== undefined
    ? { role: reference.role, asset_sha256: reference.sha256, at_seconds: reference.at }
    : { role: reference.role, asset_sha256: reference.sha256 };

/** The name a reference shows: the asset's label, else its first characters. */
export const referenceLabel = (sha256: string, assets: readonly AssetRecord[]): { label: string; kind: AssetRecord['kind']; missing: boolean } => {
  const asset = assets.find((candidate) => candidate.sha256 === sha256);
  if (asset === undefined) {
    return { label: sha256.slice(0, 10), kind: 'image', missing: true };
  }
  return { label: asset.label ?? sha256.slice(0, 10), kind: asset.kind, missing: false };
};

/**
 * The shot being written: prompt, settings, references and the reviewed plan.
 * Every edit clears the plan, so Render only ever starts what was reviewed.
 */
/**
 * What survives a reload: the shot as written, never the work in flight.
 *
 * A reviewed plan is not kept. It binds a digest the child computed against
 * the fleet as it was, so restoring one would offer Render on a plan that may
 * no longer resolve; the operator plans again, which is a click.
 */
const KEPT = [
  'prompt',
  'mode',
  'seconds',
  'aspect',
  'size',
  'steps',
  'seed',
  'seedLocked',
  'lora',
  'loraStrength',
  'sampler',
  'scheduler',
  'videoShift',
  'audioShift',
  'referenceFidelity',
  'followKind',
  'followStrength',
  'followStart',
  'followEnd',
  'quality',
  'canvas',
  'model',
  'workflow',
  'audio',
  'takes',
  'references',
] as const;

/**
 * What a source clip sets on the shot so it fits, from the library's facts:
 * the length that renders the clip's whole frame count (a retake or an
 * inpainting), a length past it (an extension), and the clip's own frame
 * size (a retake or an extension) when it is on the 64-pixel grid. A clip
 * the library could not read changes nothing, and the plan still checks.
 */
export const sourceFit = (asset: AssetRecord, workflow: ComposerState['workflow'], seconds: number | null, report: ReadinessReport | null, model: string | null): Partial<ComposerState> => {
  const fps = report?.engines?.find((engine) => engine.model === (model ?? report.default_model))?.fps;
  const frames = asset.frame_count ?? null;
  const fit: Partial<ComposerState> = {};
  const editing = workflow.editing?.operation ?? null;
  if (fps !== undefined && frames !== null && frames > 1) {
    const whole = (frames - 1) % fps === 0 ? (frames - 1) / fps : null;
    if ((editing === 'retake' || workflow.inpainting != null) && whole !== null) fit.seconds = whole;
    if (editing === 'extend' && (seconds === null || seconds * fps + 1 <= frames)) fit.seconds = Math.floor((frames - 1) / fps) + 1;
  }
  const width = asset.width ?? null;
  const height = asset.height ?? null;
  if ((editing === 'retake' || editing === 'extend') && width !== null && height !== null && width % 64 === 0 && height % 64 === 0) {
    fit.size = `${String(width)}x${String(height)}`;
    fit.aspect = null;
  }
  return fit;
};

/**
 * The attachments that survive a model change, which leaves no workflow
 * chosen. Frames suit either family. On H3, references, a followed clip and
 * a painted region (mask and source together) also suit; on LTX, a source
 * clip, a mask, paths and source audio belong only to a workflow, so they
 * are set aside. An inpainting source and mask never become an H3 region.
 */
export const usableOnModelChange = (references: DraftReference[], ltx: boolean, leavingInpaint: boolean): DraftReference[] => {
  const frame = (reference: DraftReference): boolean => reference.role === 'first_frame' || reference.role === 'last_frame' || reference.role === 'keyframe';
  if (ltx) return references.filter(frame);
  const region = !leavingInpaint && references.some((reference) => reference.role === 'mask') && references.some((reference) => reference.role === 'source');
  return references.filter((reference) => frame(reference) || reference.role === 'reference' || reference.role === 'control' || (region && (reference.role === 'mask' || reference.role === 'source')));
};

export const useComposerStore = create<ComposerState>()(persist((set, get) => {
  const edit = (patch: Partial<ComposerState>): void => {
    set({ ...patch, plan: null, error: null, revision: get().revision + 1 });
  };
  return {
    ...defaults,
    setPrompt: (prompt) => {
      edit({ prompt });
    },
    setMode: (mode) => {
      edit({ mode });
    },
    setSeconds: (seconds) => {
      edit({ seconds });
    },
    setAspect: (aspect) => {
      edit({ aspect, size: null });
    },
    presetAspect: () => {
      const aspect = get().aspect;
      return aspect === '16:9' || aspect === '9:16' || aspect === '1:1' || aspect === '4:3' ? aspect : null;
    },
    setSize: (size) => {
      edit({ size });
    },
    setSteps: (steps) => {
      edit({ steps });
    },
    setSeed: (seed) => {
      edit({ seed });
    },
    newSeed: () => {
      edit({ seed: randomSeed() });
    },
    toggleSeedLock: () => {
      set({ seedLocked: !get().seedLocked });
    },
    setLora: (lora) => {
      edit({ lora });
    },
    setLoraStrength: (loraStrength) => {
      edit({ loraStrength });
    },
    applyQuality: (option) => {
      const { aspect, size } = get();
      edit({
        quality: option.name,
        // One control sets both: the planner reads the pair, and a step
        // count without an adapter is a full render.
        lora: option.adapter ?? null,
        steps: option.steps,
        // A strength set for another adapter belongs to that adapter.
        loraStrength: null,
        // A preset is the engine's own defaults: choosing one clears every
        // other engine change too.
        sampler: null,
        scheduler: null,
        videoShift: null,
        audioShift: null,
        referenceFidelity: null,
        // A preset carries the trained canvas. An exact size goes, but its
        // shape stays: the trained canvas renders the same ratio.
        canvas: null,
        size: null,
        aspect: aspect ?? (size === null ? null : ratioOfSize(size)),
      });
    },
    setEngine: (patch) => {
      edit(patch);
    },
    setModel: (model) => {
      const report = useReadinessStore.getState().report;
      // Choosing the model already selected (the default counts as itself)
      // changes nothing: it is how a menu is closed, not a reset.
      const resolved = (id: string | null): string | null => id ?? report?.default_model ?? null;
      if (resolved(model) === resolved(get().model)) {
        // The same card, pinned or following the default: only the pin
        // changes, so the Graph's Auto still follows a later default.
        if (model !== get().model) edit({ model });
        return;
      }
      useMotionPathsStore.getState().reset();
      const engine = report?.engines?.find((candidate) => candidate.model === (model ?? report.default_model));
      const seconds = get().seconds;
      // A retained length outside the new card's range would leave the
      // slider visibly clamped while the request still held an invalid value.
      const outside = seconds !== null && ((engine?.min_seconds != null && seconds < engine.min_seconds) || (engine?.max_seconds != null && seconds > engine.max_seconds));
      const previous = get();
      // A model change discards the workflow, so what only that workflow used
      // (a source clip, a mask, paths, source audio) is set aside, as is
      // anything the new family cannot take. The files stay in the library,
      // and Undo brings the whole shot back.
      const references = usableOnModelChange(previous.references, isLtxCard(model, report), previous.workflow.inpainting != null);
      const setAside = previous.references.length - references.length;
      const restore: Partial<ComposerState> = {
        model: previous.model, references: previous.references, seconds: previous.seconds, workflow: previous.workflow, quality: previous.quality,
        lora: previous.lora, steps: previous.steps, loraStrength: previous.loraStrength, sampler: previous.sampler, scheduler: previous.scheduler,
        videoShift: previous.videoShift, audioShift: previous.audioShift, referenceFidelity: previous.referenceFidelity,
      };
      edit({ model, references, seconds: outside ? null : seconds, workflow: {}, quality: null, lora: null, steps: null, loraStrength: null, sampler: null, scheduler: null, videoShift: null, audioShift: null, referenceFidelity: null });
      if (setAside > 0) {
        useNoticesStore.getState().notify({
          tone: 'info',
          title: setAside === 1 ? 'Set aside 1 attachment the new model cannot use' : `Set aside ${String(setAside)} attachments the new model cannot use`,
          body: 'They are still in the Library.',
          action: 'Undo',
          onAction: () => {
            edit(restore);
          },
        });
      }
    },
    setWorkflow: (workflow) => {
      // A new workflow owns its sampling defaults; keeping the previous
      // workflow's explicit sampler or step count can invalidate the shot.
      const changed = workflow.pipeline !== get().workflow.pipeline;
      const leavingInpaint = get().workflow.inpainting != null && workflow.inpainting == null;
      const crossingInpaint = (get().workflow.inpainting != null) !== (workflow.inpainting != null);
      // A source workflow renders from its source, so the mode returns to auto.
      const enteringSource = (get().workflow.editing == null && workflow.editing != null) || (get().workflow.audio_conditioning == null && workflow.audio_conditioning != null);
      // A source kept across a change of edit (a retake becoming an
      // extension) is fitted again to what the new edit needs of it.
      const operation = (draft: ComposerState['workflow']) => draft.editing?.operation ?? (draft.inpainting != null ? 'inpaint' : null);
      const kept = get().references.find((reference) => reference.role === 'source');
      const asset = kept === undefined ? undefined : useAssetsStore.getState().assets.find((candidate) => candidate.sha256 === kept.sha256);
      const refit = asset !== undefined && operation(workflow) !== null && operation(workflow) !== operation(get().workflow) ? sourceFit(asset, workflow, get().seconds, useReadinessStore.getState().report, get().model) : {};
      // The selected source workflow determines ref2va, while generation
      // derives its mode from the remaining anchors after source removal.
      edit({ workflow, ...refit, ...(crossingInpaint || enteringSource ? { mode: 'auto' } : {}), ...(leavingInpaint ? { references: get().references.filter((reference) => reference.role !== 'source' && reference.role !== 'mask') } : {}), ...(changed ? { steps: null, sampler: null, scheduler: null } : {}) });
    },
    setWorkflowSource: (role, asset) => {
      // A source clip sets the shot to fit it: a retake or an inpainting
      // renders the clip's whole length, and a retake or an extension its
      // own frame size, so choosing one is not followed by a refusal.
      const fit = role === 'source' && asset !== null ? sourceFit(asset, get().workflow, get().seconds, useReadinessStore.getState().report, get().model) : {};
      if (get().workflow.inpainting != null && (role === 'source' || role === 'mask' || role === 'first_frame')) {
        // Replacing the source invalidates its mask. The optional opening
        // remains full-canvas media and is checked again by the worker.
        const kept = get().references.filter((reference) => reference.role !== role && !(role === 'source' && reference.role === 'mask') && (reference.role === 'source' || reference.role === 'mask' || reference.role === 'first_frame'));
        edit({ ...fit, references: asset === null ? kept : [...kept, { role, sha256: asset.sha256, label: asset.label ?? asset.sha256.slice(0, 10), kind: asset.kind }] });
        return;
      }
      const kept = get().references.filter((reference) => asset === null
        ? !(reference.role === role && (role !== 'reference' || reference.kind === 'audio'))
        : role === 'control' || role === 'motion_tracks' ? reference.role === 'first_frame'
          : role === 'first_frame' ? reference.role === 'motion_tracks'
          : role !== 'source' && (reference.role === 'first_frame' || reference.role === 'last_frame' || reference.role === 'keyframe'));
      edit({ ...fit, references: asset === null ? kept : [...kept, { role, sha256: asset.sha256, label: asset.label ?? asset.sha256.slice(0, 10), kind: asset.kind }] });
    },
    setAudio: (audio) => {
      edit({ audio });
    },
    setTakes: (takes) => {
      // The take count is outside the plan: a sweep reuses the reviewed plan.
      set({ takes: Math.min(8, Math.max(1, takes)) });
    },
    addReference: (reference) => {
      const kept = get().references.filter((known) => {
        // One first frame, one last frame, one keyframe per time.
        if (reference.role === 'first_frame' || reference.role === 'last_frame') {
          return known.role !== reference.role;
        }
        if (reference.role === 'keyframe') {
          return !(known.role === 'keyframe' && known.at === reference.at);
        }
        // The ControlNet reads one followed clip, one mask and one source: a
        // new one replaces the old.
        if (isSteering(reference.role)) {
          return known.role !== reference.role;
        }
        return true;
      });
      edit({ references: [...kept, reference] });
    },
    setFollow: (patch) => {
      edit(patch);
    },
    setRegion: (region) => {
      // The mask and the clip it is cut from arrive and leave together, as
      // one edit, so undo never leaves half a region.
      const kept = get().references.filter((known) => known.role !== 'mask' && known.role !== 'source');
      edit({ references: region === null ? kept : [...kept, region.source, region.mask] });
    },
    removeReference: (index) => {
      const removed = get().references[index];
      const { inpainting, editing } = get().workflow;
      // On H3 a source is read only behind its mask, and a mask without its
      // source is not the region the operator painted: either chip removes
      // both. An LTX inpainting keeps its source when its mask goes (a new
      // one can be painted), and its mask goes with its source.
      const region = inpainting == null && editing == null
        ? removed !== undefined && (removed.role === 'mask' || removed.role === 'source')
        : removed?.role === 'source';
      edit({ references: get().references.filter((known, at) => at !== index && !(region && (known.role === 'mask' || known.role === 'source'))) });
    },
    dropAsset: (sha256) => {
      const dropped = get().references.filter((reference) => reference.sha256 === sha256);
      if (dropped.length === 0) {
        return;
      }
      // As with the chips: on H3 a mask or its take leaving the library takes
      // the whole region with it, never half of one; an LTX inpainting keeps
      // its source when only its mask goes.
      const { inpainting, editing } = get().workflow;
      const region = inpainting == null && editing == null
        ? dropped.some((reference) => reference.role === 'mask' || reference.role === 'source')
        : dropped.some((reference) => reference.role === 'source');
      edit({ references: get().references.filter((reference) => reference.sha256 !== sha256 && !(region && (reference.role === 'mask' || reference.role === 'source'))) });
    },
    request: () => {
      const state = get();
      const request: RenderRequest = { ...state.workflow, prompt: state.prompt, audio: state.audio, references: state.references.map(wireReference) };
      if (state.mode !== 'auto') {
        request.mode = state.mode;
      }
      if (state.seconds !== null) {
        request.seconds = state.seconds;
      }
      if (state.size !== null) {
        request.size = state.size;
      } else if (state.aspect !== null) {
        request.aspect_ratio = state.aspect;
      }
      if (state.size === null && state.canvas === 'draft') {
        // The trained edge is the child's default, so only a draft is said.
        request.canvas = 'draft';
      }
      if (state.steps !== null) {
        request.steps = state.steps;
      }
      if (state.seed !== null) {
        request.seed = state.seed;
      }
      if (state.lora !== null) {
        request.lora = state.lora;
      }
      if (state.loraStrength !== null) {
        request.lora_strength = state.loraStrength;
      }
      if (state.sampler !== null) {
        request.sampler = state.sampler;
      }
      if (state.scheduler !== null) {
        request.scheduler = state.scheduler;
      }
      if (state.videoShift !== null) {
        request.video_shift = state.videoShift;
      }
      if (state.audioShift !== null) {
        request.audio_shift = state.audioShift;
      }
      // Reference sizing belongs to a reference render. A sizing set while
      // the shot was one stays in the draft (it returns with a reference) but
      // is not sent once the shot is something else: the planner would refuse
      // it, and the control that could clear it is hidden outside that mode.
      const referenceRender = state.mode === 'ref2va' || (state.mode === 'auto' && state.references.some((reference) => reference.role === 'reference'));
      if (state.referenceFidelity !== null && referenceRender) {
        request.reference_fidelity = state.referenceFidelity;
      }
      // The ControlNet settings belong to a followed clip or a painted region.
      // Kept in the draft when both go (they return with the next one), they
      // are sent only beside one: the planner refuses them otherwise. The
      // guide kind means something only beside a followed clip.
      const following = state.references.some((reference) => reference.role === 'control');
      const regenerating = state.references.some((reference) => reference.role === 'mask');
      if (following && state.followKind !== null && state.workflow.union_control == null && state.workflow.motion_tracks == null && state.workflow.inpainting == null) {
        request.control_kind = state.followKind;
      }
      if ((following || regenerating) && state.workflow.union_control == null && state.workflow.motion_tracks == null && state.workflow.inpainting == null) {
        if (state.followStrength !== null) {
          request.control_strength = state.followStrength;
        }
        if (state.followStart !== null) {
          request.control_start = state.followStart;
        }
        if (state.followEnd !== null) {
          request.control_end = state.followEnd;
        }
      }
      if (state.model !== null) {
        request.model = state.model;
      }
      return request;
    },
    review: async () => {
      // What the page can tell on its own is said at once, without a round
      // trip that would answer in the child's terms.
      const scenes = get().workflow.prompt_relay?.segments ?? [];
      if (scenes.some((scene) => scene.prompt.trim() === '')) {
        set({ error: 'Write a prompt for every scene, or remove the empty ones' });
        return null;
      }
      set({ planning: true, error: null });
      const revision = get().revision;
      try {
        const picked = get().seed === null;
        const plan = await getClient().plan(get().request());
        if (get().revision !== revision) {
          // The shot changed while the child was planning; that plan reviewed
          // something else and must not enable Render for this one.
          set({ planning: false });
          return null;
        }
        // The child chose the seed when it was auto; it is shown and sent back
        // with the digest so the start is exactly the reviewed plan.
        const seed = picked && plan.seed !== null ? { seed: plan.seed } : {};
        // A quality set for another card (attaching a reference moves the shot
        // to the reference card, whose adapters differ) is dropped by the
        // planner, which says so in its warnings and chooses the card's own.
        // The shot takes that choice, steps included, so the quality readout
        // and the next request follow the plan; the digest does not bind the
        // warnings, so the reviewed plan stays startable.
        const lora = get().lora;
        // The preset is read back from the pair on the new card, where the
        // name chosen on the old one may mean something else.
        const quality = lora !== null && plan.adapter !== lora ? { lora: plan.adapter, steps: plan.steps, loraStrength: null, quality: null } : {};
        set({ plan, planning: false, ...seed, ...quality });
        return plan;
      } catch (error: unknown) {
        // A refusal of an older request says nothing about the current one.
        set(get().revision === revision ? { planning: false, error: message(error) } : { planning: false });
        return null;
      }
    },
    render: async () => {
      const state = get();
      if (state.plan === null) {
        set({ error: 'plan the shot first' });
        return [];
      }
      if (state.plan.render_host === undefined || state.plan.render_host === null) {
        set({ error: 'the model is not placed on any node' });
        return [];
      }
      const revision = state.revision;
      // The draft's own Render: what starts is this shot's.
      const outcome = await startSweep(state.request(), state.plan.seed ?? randomSeed(), state.takes, state.plan, () => true);
      if (get().revision !== revision) {
        // The operator moved on while the launch ran; the cleanup belongs to
        // the shot that launched, not the one being written now.
        return outcome.started;
      }
      if (outcome.error !== null) {
        set({ error: outcome.error });
      }
      if (outcome.started.length > 0 && !get().seedLocked) {
        // The next take gets a fresh seed unless the seed is held.
        set({ seed: null, plan: null });
      }
      return outcome.started;
    },
    load: (input, assets) => {
      useMotionPathsStore.getState().reset();
      const references = (input.references ?? []).map((reference) => {
        const named = referenceLabel(reference.asset_sha256, assets);
        return {
          role: reference.role,
          sha256: reference.asset_sha256,
          label: named.label,
          kind: named.kind,
          ...(reference.role === 'keyframe' && reference.at_seconds !== undefined && reference.at_seconds !== null ? { at: reference.at_seconds } : {}),
          ...(named.missing ? { missing: true } : {}),
        };
      });
      set({
        ...defaults,
        // A load is an edit: the revision moves on, so a review of the
        // previous request cannot land on this one.
        revision: get().revision + 1,
        prompt: input.prompt,
        mode: input.mode ?? 'auto',
        seconds: input.seconds ?? null,
        aspect: null,
        size: input.size ?? null,
        steps: input.steps ?? null,
        seed: input.seed ?? null,
        seedLocked: input.seed !== undefined && input.seed !== null,
        lora: input.lora ?? null,
        loraStrength: input.lora_strength ?? null,
        sampler: input.sampler ?? null,
        scheduler: input.scheduler ?? null,
        videoShift: input.video_shift ?? null,
        audioShift: input.audio_shift ?? null,
        referenceFidelity: input.reference_fidelity ?? null,
        followKind: input.control_kind ?? null,
        followStrength: input.control_strength ?? null,
        followStart: input.control_start ?? null,
        followEnd: input.control_end ?? null,
        // A request carries the pair, not the preset's name; the preset is
        // read back from the pair on the card the shot lands on.
        quality: null,
        canvas: input.canvas === 'draft' ? 'draft' : null,
        model: input.model ?? null,
        workflow: {
          pipeline: input.pipeline ?? null, decoder: input.decoder ?? null, guidance: input.guidance ?? null, negative_prompt: input.negative_prompt ?? null,
          temporal_upscalings: input.temporal_upscalings ?? 0,
          generated_keyframe_interval: input.generated_keyframe_interval ?? null, duration: input.duration ?? 'fixed',
          duration_min_seconds: input.duration_min_seconds ?? null, audio_conditioning: input.audio_conditioning ?? null,
          editing: input.editing ?? null, prompt_relay: input.prompt_relay ?? null, union_control: input.union_control ?? null, motion_tracks: input.motion_tracks ?? null, inpainting: input.inpainting ?? null,
        },
        audio: input.audio ?? true,
        references,
      });
      if (input.aspect_ratio !== undefined && input.aspect_ratio !== null && (input.size === undefined || input.size === null)) {
        // Any ratio the contract allows is kept, preset or not.
        set({ aspect: input.aspect_ratio });
      }
    },
    reset: (model = null) => {
      useMotionPathsStore.getState().reset();
      // A reset is an edit: the revision moves on, so a review or a launch
      // of the shot that was cleared cannot land on the next one.
      set({ ...defaults, model, revision: get().revision + 1 });
    },
  };
}, {
  name: 'skulk-studio-draft',
  version: 1,
  // A draft is this machine's, like the library it points at.
  partialize: (state) => Object.fromEntries(KEPT.map((key) => [key, state[key]])) as Partial<ComposerState>,
}));
