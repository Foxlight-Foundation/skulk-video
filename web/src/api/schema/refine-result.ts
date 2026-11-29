// GENERATED from schemas/video-studio-refine-result-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * The rewritten prompt and what produced it.
 */
export interface RefineResult {
  elapsed_seconds: number;
  /**
   * Which MiniMax guide the rewrite followed.
   */
  guide: 'base' | 'reference';
  /**
   * Pinned digest of that guide's text.
   */
  guide_sha256: string;
  input_tokens?: number | null;
  labels?: ReferenceLabel[];
  mode: 't2va' | 'fl2va' | 'ref2va';
  /**
   * Chat model card that rewrote it.
   */
  model: string;
  output_tokens?: number | null;
  /**
   * The rewritten prompt, cut when the whole result would not fit the operation journal's bound; the file at prompt_path holds it whole.
   */
  prompt: string;
  /**
   * File inside the studio root with the whole prompt.
   */
  prompt_path: string;
  /**
   * Whether prompt is cut; the file is not.
   */
  truncated?: boolean;
  warnings?: string[];
}
/**
 * How one attached asset is named inside the rewritten prompt.
 */
export interface ReferenceLabel {
  asset_sha256: string;
  /**
   * Time a timed keyframe anchors, in seconds.
   */
  at_seconds?: number | null;
  kind: 'image' | 'video' | 'audio' | 'data';
  /**
   * The guide's label, such as Picture 1.
   */
  label: string;
  role: 'first_frame' | 'last_frame' | 'keyframe' | 'reference' | 'control' | 'mask' | 'source' | 'motion_tracks';
}
