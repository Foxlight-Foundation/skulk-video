// GENERATED from schemas/video-studio-render-request-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * What the studio renders; validated against the card before submission.
 */
export interface RenderRequest {
  /**
   * Canvas shape when size is omitted; both terms positive, up to four digits, so an image's pixel shape is a valid ratio. With neither size nor ratio, an attached first frame (else last frame) image sets the shape.
   */
  aspect_ratio?: string | null;
  audio?: boolean;
  audio_conditioning?: AudioConditioning | null;
  /**
   * Audio sigma shift; omitted keeps the adapter's, else the card's.
   */
  audio_shift?: number | null;
  /**
   * Groups renders started together, such as a seed sweep. It has no effect on the render, is not sent to the engine, and is not part of the plan or its digest; the Studio shows a batch as one group.
   */
  batch?: string | null;
  /**
   * The short edge a ratio renders at when no exact size is given: `trained`, the card's own (the default), or `draft`, a cheaper canvas for exploring a shot before rendering it at full size.
   */
  canvas?: ('trained' | 'draft') | null;
  /**
   * Fraction of the schedule at which it stops; omitted is 1.
   */
  control_end?: number | null;
  /**
   * What the render derives from the control clip: pose, depth, or edges; omitted takes the card's default guide. Needs a control clip.
   */
  control_kind?: ('pose' | 'depth' | 'edges') | null;
  /**
   * Fraction of the schedule at which the ControlNet starts; omitted is 0.
   */
  control_start?: number | null;
  /**
   * How hard the ControlNet steers, by the guide or the mask; omitted takes the card's. Needs a control clip or a mask.
   */
  control_strength?: number | null;
  decoder?: ('convolutional' | 'diffusion') | null;
  duration?: 'fixed' | 'auto';
  /**
   * Automatic duration lower bound; seconds is the maximum.
   */
  duration_min_seconds?: number | null;
  editing?: Editing | null;
  generated_keyframe_interval?: number | null;
  guidance?: Guidance | null;
  inpainting?: Inpainting | null;
  /**
   * Named card adapter; omitted selects the fastest adapter for the mode.
   */
  lora?: string | null;
  lora_strength?: number | null;
  /**
   * Generation mode; derived from references when omitted.
   */
  mode?: ('t2va' | 'fl2va' | 'ref2va') | null;
  /**
   * Video model card; the default otherwise.
   */
  model?: string | null;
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
  /**
   * Digest of the plan the caller reviewed; a start whose resolved plan differs is refused instead of rendering something else.
   */
  plan_digest?: string | null;
  prompt: string;
  prompt_relay?: PromptRelay | null;
  /**
   * How a reference render sizes its reference images; omitted keeps the engine default. Reference renders only.
   */
  reference_fidelity?: ('match' | 'max') | null;
  references?: Reference[];
  /**
   * Sampler from the card's engine list; omitted keeps the engine default.
   */
  sampler?: string | null;
  /**
   * Sigma schedule from the card's engine list; omitted keeps the engine default.
   */
  scheduler?: string | null;
  /**
   * Clip length; the card's default length otherwise.
   */
  seconds?: number | null;
  seed?: number | null;
  /**
   * Exact canvas WIDTHxHEIGHT; both dimensions positive.
   */
  size?: string | null;
  steps?: number | null;
  /**
   * DFR temporal x2 passes; one doubles frame density and playback FPS together.
   */
  temporal_upscalings?: 0 | 1;
  union_control?: UnionControl | null;
  /**
   * Video sigma shift; omitted keeps the adapter's, else the card's.
   */
  video_shift?: number | null;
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
 * One conditioning attachment, addressed by the asset it was stored as.
 */
export interface Reference {
  /**
   * SHA-256 of an asset in the studio's asset library.
   */
  asset_sha256: string;
  /**
   * Time into the clip a keyframe anchors; required for that role and absent for every other. The engine snaps it to the nearest frame.
   */
  at_seconds?: number | null;
  role: 'first_frame' | 'last_frame' | 'keyframe' | 'reference' | 'control' | 'mask' | 'source' | 'motion_tracks';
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
