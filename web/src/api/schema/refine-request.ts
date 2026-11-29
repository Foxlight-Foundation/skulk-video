// GENERATED from schemas/video-studio-refine-request-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * An operator's intent to rewrite into the model's prompt structure.
 *
 * The references are the same library assets a render attaches; their
 * roles and kinds decide which guide applies and how each asset is
 * labelled in the rewritten prompt.
 */
export interface RefineRequest {
  /**
   * Generation mode; derived from references when omitted.
   */
  mode?: ('t2va' | 'fl2va' | 'ref2va') | null;
  /**
   * Chat model card to rewrite with; the configured or first ready one otherwise.
   */
  model?: string | null;
  /**
   * Digest of the plan the caller reviewed; a start whose resolved model, guide, or labels differ is refused instead of rewriting through something else.
   */
  plan_digest?: string | null;
  prompt: string;
  references?: Reference[];
  /**
   * Intended clip length; keyframe alignment marks need it.
   */
  seconds?: number | null;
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
