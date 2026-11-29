// GENERATED from schemas/video-studio-takes-call-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * Housekeeping on one finished take.
 *
 * The render journal prunes itself past its keep count, so a take an
 * operator values can be evicted while one they do not want lingers.
 * `keep` protects a take from that pruning, `forget` releases it again,
 * and `delete` removes the clip, its thumbnail and its row now.
 */
export interface TakesCall {
  op: 'list' | 'keep' | 'forget' | 'delete';
  operation_id?: string | null;
}
