// GENERATED from schemas/video-studio-takes-report-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * The operator's marks as they stand, after any housekeeping call.
 *
 * Every verb answers with the whole set rather than one take's state, so a
 * page that has just loaded knows what was kept and what was deleted in an
 * earlier session without asking again.
 */
export interface TakesReport {
  deleted?: string[];
  kept?: string[];
  pruned?: string[];
}
