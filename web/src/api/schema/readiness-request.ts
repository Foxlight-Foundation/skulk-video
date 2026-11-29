// GENERATED from schemas/video-studio-readiness-request-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * Observe the fleet, optionally including one selected card's controls.
 */
export interface ReadinessRequest {
  /**
   * Video model whose controls must appear in the bounded report; does not place or download it.
   */
  model?: string | null;
}
