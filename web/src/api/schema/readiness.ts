// GENERATED from schemas/video-studio-readiness-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * Fleet readiness for rendering, observed through the host Skulk API.
 */
export interface ReadinessReport {
  api_reachable: boolean;
  /**
   * The default model's host is rendering; a new render queues behind it rather than being refused.
   */
  busy?: boolean;
  /**
   * The default card's shortest and longest clip in seconds; a blank length renders the card's default_seconds.
   */
  clip_seconds?: [number, number] | null;
  /**
   * Friendly name of the node holding the default card on a video engine, computed from the whole placement set; the lane's placed list is bounded and may not show it.
   */
  default_host?: string | null;
  default_model?: string | null;
  /**
   * Family-specific facts per video card: workflows, canvas rules, adapters, license and available engine controls.
   */
  engines?: CardEngine[];
  lanes?: LaneReport[];
  /**
   * Named quality settings per placed card, cheapest first within each. A shot's card is the plan's, which a reference can change.
   */
  qualities?: QualityOption[];
  ready: boolean;
  reasons?: string[];
  /**
   * Video cards the catalog lists that this release cannot read, so it offers them nowhere; a newer Studio may.
   */
  unreadable_models?: string[];
  /**
   * Video cards the catalog lists.
   */
  video_models?: string[];
}
/**
 * What the engine tier edits on one card, and what each change costs.
 *
 * The Quality preset sets an adapter and a step count; the engine tier
 * unfolds it so the steps, the canvas, the adapter and its strength can be
 * changed one at a time, each read as a change against the preset. The
 * page draws that editor from these facts and moves the estimate as the
 * operator types, without a plan call per keystroke: the cost terms are
 * the planner's own, so the figure the editor shows is the figure the plan
 * will show.
 */
export interface CardEngine {
  adapters?: AdapterOption[];
  audio_conditioning?: boolean;
  audio_shift?: number | null;
  automatic_duration?: boolean;
  automatic_duration_modes?: ('t2va' | 'fl2va' | 'ref2va')[];
  canvas_multiple: number;
  /**
   * @minItems 2
   * @maxItems 2
   */
  control_strength_bounds?: [number, number];
  decoder_modes?: {
    [k: string]: ('t2va' | 'fl2va' | 'ref2va')[];
  };
  decoders?: ('convolutional' | 'diffusion')[];
  default_control_strength?: number | null;
  /**
   * @minItems 2
   * @maxItems 2
   */
  default_control_window?: [number, number];
  default_guide?: ('pose' | 'depth' | 'edges') | null;
  default_reference_fidelity?: ('match' | 'max') | null;
  default_sampler?: string | null;
  default_scheduler?: string | null;
  default_seconds: number;
  default_steps: number;
  display_name?: string | null;
  draft_short_edge: number;
  editing?: ('retake' | 'extend')[];
  family?: string;
  fps: number;
  frame_grid_multiple?: number;
  frame_grid_offset?: number;
  generated_keyframes?: boolean;
  guidance?: Guidance | null;
  guides?: GuideOption[];
  inpainting?: boolean;
  license_name?: string | null;
  license_notice?: string | null;
  /**
   * The selected card's declared model-license page.
   */
  license_url?: string | null;
  max_pixels?: number | null;
  max_seconds?: number | null;
  min_seconds?: number | null;
  min_short_edge?: number | null;
  model: string;
  motion_tracks?: boolean;
  pipeline_defaults?: {
    [k: string]: WorkflowDefaults;
  };
  pipeline_modes?: {
    [k: string]: ('t2va' | 'fl2va' | 'ref2va')[];
  };
  pipelines?: (
    'distilled_two_stage' | 'dev_two_stage' | 'hq_two_stage' | 'dfr' | 'retake' | 'extend' | 'motion_tracks' | 'inpaint'
  )[];
  prompt_relay?: boolean;
  reference_fidelities?: ('match' | 'max')[];
  sampler_passes?: ([number, number] | null)[];
  samplers?: string[];
  sampling_stage_steps?: number[];
  schedulers?: string[];
  /**
   * @minItems 2
   * @maxItems 2
   */
  shift_bounds?: [number, number];
  speed?: HostSpeed | null;
  /**
   * Selected DFR assets support the optional temporal x2 pass.
   */
  temporal_upscaling?: boolean;
  /**
   * DFR modes whose exact temporal upscaler is available.
   */
  temporal_upscaling_modes?: ('t2va' | 'fl2va' | 'ref2va')[];
  trained_short_edge: number;
  transformer_variant?: ('distilled' | 'dev') | null;
  union_control?: boolean;
  union_guides?: GuideOption[];
  video_shift?: number | null;
}
/**
 * One adapter a card offers, as the engine tier lists it.
 */
export interface AdapterOption {
  audio_shift?: number | null;
  modes?: string[];
  name: string;
  steps?: number | null;
  strength?: number | null;
  video_shift?: number | null;
}
/**
 * Guidance applied to the guided LTX base stage.
 */
export interface Guidance {
  /**
   * Audio classifier-free guidance scale.
   */
  audio_cfg?: number;
  /**
   * Cross-attention guidance between audio and video.
   */
  modality_scale?: number;
  /**
   * Spatiotemporal guidance scale on the trained block.
   */
  stg_scale?: number;
  /**
   * Video classifier-free guidance scale.
   */
  video_cfg?: number;
}
/**
 * One guide a card derives from a control clip, and the modes it serves.
 */
export interface GuideOption {
  kind: 'pose' | 'depth' | 'edges';
  modes?: ('t2va' | 'fl2va' | 'ref2va')[];
}
/**
 * Published sampling defaults for one workflow on the selected artifact.
 */
export interface WorkflowDefaults {
  base_steps: number;
  guidance?: Guidance | null;
  sampler: string;
  sampling_stage_steps: number[];
}
/**
 * One host's learned speed on one card, from its own finished renders.
 *
 * A render costs ``start_seconds`` once, ``seconds_per_pass`` for every
 * model evaluation, and ``tail_seconds`` outside the sampler. The seconds
 * per pass are known at the canvases the host has rendered and interpolated
 * between them in log-log space; beyond them they scale with the canvas
 * volume by ``grow_exponent`` upward and ``shrink_exponent`` downward.
 */
export interface HostSpeed {
  grow_exponent: number;
  host: string;
  points: SpeedPoint[];
  renders: number;
  shrink_exponent: number;
  start_seconds: number;
  tail_seconds: number;
}
/**
 * Seconds per model evaluation at one canvas volume on one host.
 */
export interface SpeedPoint {
  renders: number;
  seconds_per_pass: number;
  volume: number;
}
/**
 * One fleet node that can serve video renders.
 */
export interface LaneReport {
  backends: string[];
  node: string;
  placed_models?: string[];
}
/**
 * One named quality the studio offers, resolved from the default card.
 *
 * The planner takes the fewest-step adapter when a request names none, and
 * an explicit step count drops the adapter entirely, so a studio with no
 * adapter control renders every take at the fastest setting and has no way
 * to ask for the middle. These are the settings behind one control: each
 * names the adapter and step count it sets, and what it costs.
 */
export interface QualityOption {
  adapter?: string | null;
  estimated_seconds?: number | null;
  model: string;
  name: 'draft' | 'standard' | 'best';
  note: string;
  steps: number;
  title: string;
}
