// GENERATED from schemas/video-studio-render-plan-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * The resolved render: what will be submitted and what it should cost.
 *
 * The digest binds the whole plan; a steward proposal or a UI confirmation
 * approves exactly this and ``start`` refuses a request whose plan differs.
 */
export interface RenderPlan {
  adapter: string | null;
  /**
   * Effective adapter strength: the request's, else the card default.
   */
  adapter_strength?: number | null;
  audio: boolean;
  audio_conditioning?: AudioConditioning | null;
  /**
   * Audio sigma shift the render uses; none keeps the model's built-in value.
   */
  audio_shift?: number | null;
  /**
   * Where the audio shift came from. Descriptive; outside the digest.
   */
  audio_shift_from?: 'request' | 'adapter' | 'card' | 'model';
  /**
   * The short edge a ratio was rendered at, the card's trained edge or the studio's draft edge; none when the request gave an exact size. Descriptive; the canvas itself binds the digest.
   */
  canvas_edge?: ('trained' | 'draft') | null;
  /**
   * What decided the canvas: the request's size, its aspect ratio, the attached keyframe's shape, or the card's default. Descriptive; outside the digest.
   */
  canvas_from?: 'size' | 'aspect_ratio' | 'keyframe' | 'card';
  /**
   * Where it stops steering; none without a control clip or a mask.
   */
  control_end?: number | null;
  /**
   * The guide derived from the control clip; none without one.
   */
  control_kind?: ('pose' | 'depth' | 'edges') | null;
  /**
   * Where the ControlNet starts steering; none without a control clip or a mask.
   */
  control_start?: number | null;
  /**
   * ControlNet strength the shot sets; none takes the card's.
   */
  control_strength?: number | null;
  decoder?: ('convolutional' | 'diffusion') | null;
  /**
   * Model name to show; the license requires it.
   */
  display_name: string;
  duration?: 'fixed' | 'auto';
  /**
   * Automatic duration lower bound; seconds is the maximum.
   */
  duration_min_seconds?: number | null;
  editing?: Editing | null;
  /**
   * What the estimate rests on, for the operator. Outside the digest.
   */
  estimate_basis?: string | null;
  /**
   * Wall clock learned from the host's own renders of this card; none before its first. Descriptive; outside the digest.
   */
  estimated_seconds?: number | null;
  family?: string;
  fps: number;
  frames: number;
  generated_keyframe_interval?: number | null;
  guidance?: Guidance | null;
  height: number;
  inpainting?: Inpainting | null;
  /**
   * Compute backend tag of the render host, when placed.
   */
  lane?: string | null;
  license_notice?: string | null;
  mode: 't2va' | 'fl2va' | 'ref2va';
  model: string;
  motion_tracks?: MotionTracks | null;
  negative_prompt?: string | null;
  pipeline?:
    | (
        | 'distilled_two_stage'
        | 'dev_two_stage'
        | 'hq_two_stage'
        | 'dfr'
        | 'retake'
        | 'extend'
        | 'motion_tracks'
        | 'inpaint'
      )
    | null;
  plan_digest: string;
  prompt_relay?: PromptRelay | null;
  /**
   * Reference sizing of a reference render; none for other modes.
   */
  reference_fidelity?: ('match' | 'max') | null;
  /**
   * Friendly name of the node holding the model, when placed.
   */
  render_host?: string | null;
  /**
   * Sampler the render uses.
   */
  sampler?: string | null;
  /**
   * Published stage intervals, separate from the base-step input.
   */
  sampling_stage_steps?: number[];
  /**
   * Sigma schedule the render uses.
   */
  scheduler?: string | null;
  seconds: number;
  /**
   * Seed the render uses; chosen by the studio when the request left it blank. A start sends it back with the digest.
   */
  seed: number | null;
  steps: number;
  /**
   * DFR temporal x2 passes; one doubles frame density and playback FPS together.
   */
  temporal_upscalings?: 0 | 1;
  union_control?: UnionControl | null;
  /**
   * Video sigma shift the render uses; none keeps the model's built-in value.
   */
  video_shift?: number | null;
  /**
   * Where the video shift came from. Descriptive; outside the digest.
   */
  video_shift_from?: 'request' | 'adapter' | 'card' | 'model';
  warnings?: string[];
  width: number;
}
/**
 * Use a segment of the attached source audio as generation context.
 */
export interface AudioConditioning {
  start_seconds?: number;
}
/**
 * Regenerate a temporal region, or extend a source video to a total length.
 */
export interface Editing {
  end_seconds?: number | null;
  operation: 'retake' | 'extend';
  regenerate_audio?: boolean;
  start_seconds?: number | null;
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
 * Place the complete source clip inside the explicit output canvas.
 */
export interface Inpainting {
  left?: number;
  top?: number;
}
/**
 * Path influence only; the coordinates remain separately verified media.
 */
export interface MotionTracks {
  adapter_strength?: number;
  guide_strength?: number;
}
/**
 * Ordered scene prompts interpreted by the selected LTX workflow.
 */
export interface PromptRelay {
  segments: PromptSegment[];
}
/**
 * A scene prompt and its relative share of the generated timeline.
 */
export interface PromptSegment {
  /**
   * Relative share of the actual clip timeline.
   */
  length: number;
  prompt: string;
}
/**
 * Steer LTX structure with one aligned clip and the selected Union adapter.
 */
export interface UnionControl {
  adapter_strength?: number;
  guide?: 'pose' | 'depth' | 'edges';
  guide_strength?: number;
  /**
   * The clip already contains the selected guide; skip RGB preprocessing.
   */
  preprocessed?: boolean;
}
