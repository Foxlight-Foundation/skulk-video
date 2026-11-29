// GENERATED from schemas/video-studio-operation-plan-v1.json by tools/generate-api-types.ts; do not edit.

export type JsonValue = unknown;

/**
 * Immutable estimate a caller reviews before ``start``.
 */
export interface OperationPlan {
  estimated_cost_microunits?: number | null;
  estimated_seconds?: number | null;
  expires_at: number;
  /**
   * The input to start with: the caller's, completed with what the plan chose (a seed, for one) and carrying ``plan_digest``, so the reviewed plan is the one that starts. Absent when the operation chooses nothing beyond the caller's input.
   */
  input?: {
    [k: string]: JsonValue;
  } | null;
  plan_digest: string;
  summary: string;
}
