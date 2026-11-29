import type { AssetRecord, QualityOption, Reference, RenderPlan, RenderRequest } from '../api';
import type { AspectRatio } from '../components/FramePicker';
import type { FollowKind } from '../components/FollowEditor';

export type { FollowKind };

/** LTX settings kept together so H3 edits never supply LTX engine defaults. */
export type WorkflowDraft = Pick<RenderRequest, 'pipeline' | 'decoder' | 'guidance' | 'negative_prompt' | 'generated_keyframe_interval' | 'temporal_upscalings' | 'duration' | 'duration_min_seconds' | 'audio_conditioning' | 'editing' | 'prompt_relay' | 'union_control' | 'motion_tracks' | 'inpainting'>;

export type Mode = 'auto' | 't2va' | 'fl2va' | 'ref2va';

/** A reference as the page holds it: the asset, its role, and the name to show. */
export interface DraftReference {
  role: Reference['role'];
  sha256: string;
  /** The asset's label or file name; the digest's first characters otherwise. */
  label: string;
  kind: AssetRecord['kind'];
  /** Seconds into the clip, for a keyframe. */
  at?: number | undefined;
  /** The asset is no longer in the library. */
  missing?: boolean;
}

/** A region to regenerate: the painted mask and the take it is cut from. */
export interface DraftRegion {
  mask: DraftReference;
  source: DraftReference;
}

/** The follow settings one gesture may change together. */
export type FollowPatch = Partial<Pick<ComposerState, 'followKind' | 'followStrength' | 'followStart' | 'followEnd'>>;

/** The fields an engine-tier change may move together. */
export type EnginePatch = Partial<
  Pick<ComposerState, 'quality' | 'lora' | 'steps' | 'loraStrength' | 'size' | 'canvas' | 'aspect' | 'sampler' | 'scheduler' | 'videoShift' | 'audioShift' | 'referenceFidelity'>
>;

export interface ComposerState {
  workflow: WorkflowDraft;
  /** One workflow edit invalidates the reviewed plan. */
  setWorkflow: (workflow: WorkflowDraft) => void;
  /** Choose source audio or an editing clip while preserving only compatible anchors. */
  setWorkflowSource: (role: 'reference' | 'source' | 'control' | 'first_frame' | 'motion_tracks' | 'mask', asset: AssetRecord | null) => void;
  prompt: string;
  mode: Mode;
  /** Clip length in seconds; null renders the card's default length. */
  seconds: number | null;
  /** One of the picker's ratios, or any `W:H` the contract allows from a loaded request. */
  aspect: string | null;
  /** Bumped by every edit; a review lands only when it reviewed the current revision. */
  revision: number;
  /** Exact canvas `WIDTHxHEIGHT`; wins over the aspect. */
  size: string | null;
  steps: number | null;
  /** null is auto: the child picks one at plan time. */
  seed: number | null;
  /** A locked seed survives a new plan; an unlocked one is chosen again. */
  seedLocked: boolean;
  lora: string | null;
  /** Adapter strength; null leaves it to the child. */
  loraStrength: number | null;
  /** A sampler from the card's engine list; null keeps the engine default. */
  sampler: string | null;
  /** A sigma schedule from the card's engine list; null keeps the engine default. */
  scheduler: string | null;
  /** The video sigma shift; null keeps the adapter's, else the card's. */
  videoShift: number | null;
  /** The audio sigma shift; null keeps the adapter's, else the card's. */
  audioShift: number | null;
  /** How a reference render sizes its references; null keeps the engine default. */
  referenceFidelity: 'match' | 'max' | null;
  /** What the render derives from the clip it follows; null takes the card's default. */
  followKind: FollowKind | null;
  /** How hard the followed clip steers; null takes the card's. */
  followStrength: number | null;
  /** Fraction of the schedule at which following starts; null is the start. */
  followStart: number | null;
  /** Fraction of the schedule at which it stops; null is the end. */
  followEnd: number | null;
  /**
   * The Quality preset the shot was set from; null is the cheapest, which is
   * what the planner picks for a bare request. Engine-tier edits keep it, so
   * they read as changes against it rather than replacing it.
   */
  quality: QualityOption['name'] | null;
  /** `draft` renders the ratio at the card's draft edge; null is its trained edge. An exact size wins. */
  canvas: 'draft' | null;
  /** null leaves the model to the child's default. */
  model: string | null;
  audio: boolean;
  /** Takes to start together; above one is a seed sweep. */
  takes: number;
  references: DraftReference[];
  /** The reviewed plan; any edit clears it. */
  plan: RenderPlan | null;
  planning: boolean;
  /** The last refusal from plan or render. */
  error: string | null;
  setPrompt: (prompt: string) => void;
  setMode: (mode: Mode) => void;
  setSeconds: (seconds: number | null) => void;
  setAspect: (aspect: AspectRatio | null) => void;
  /** Whether the aspect is one the picker offers. */
  presetAspect: () => AspectRatio | null;
  setSize: (size: string | null) => void;
  setSteps: (steps: number | null) => void;
  setSeed: (seed: number | null) => void;
  newSeed: () => void;
  toggleSeedLock: () => void;
  setLora: (lora: string | null) => void;
  setLoraStrength: (strength: number | null) => void;
  /** Sets a preset: its adapter and steps, the card's strength, the trained canvas. Clears every engine-tier change. */
  applyQuality: (option: QualityOption) => void;
  /** One engine-tier change as one edit, so a gesture that moves several fields is one undo step. */
  setEngine: (patch: EnginePatch) => void;
  setModel: (model: string | null) => void;
  setAudio: (audio: boolean) => void;
  setTakes: (takes: number) => void;
  addReference: (reference: DraftReference) => void;
  /** Sets what the shot takes from the clip it follows, as one edit. */
  setFollow: (patch: FollowPatch) => void;
  /** Regenerates a painted region of a take, or stops (null): the mask and its source clip as one edit. */
  setRegion: (region: DraftRegion | null) => void;
  removeReference: (index: number) => void;
  /** Drops every reference to an asset that left the library, and the rest of a region it was half of. */
  dropAsset: (sha256: string) => void;
  /** The request as the child would receive it. */
  request: () => RenderRequest;
  /** Reviews the request into a plan; the plan's seed is written back when the seed was auto. */
  review: () => Promise<RenderPlan | null>;
  /** Starts the reviewed plan, as one take or a sweep; returns the started ids. */
  render: () => Promise<string[]>;
  /** Loads a recorded request back for editing; assets name the references. */
  load: (input: RenderRequest, assets: readonly AssetRecord[]) => void;
  /** Clears the shot and reviewed plan, optionally retaining an explicit model selection. */
  reset: (model?: string | null) => void;
}
