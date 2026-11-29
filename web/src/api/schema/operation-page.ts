// GENERATED from schemas/video-studio-operation-page-v1.json by tools/generate-api-types.ts; do not edit.

export type JsonValue = unknown;

/**
 * One page of retained operations, newest first, compacted.
 *
 * Results and backend references can each reach their bounds, so a listing
 * carries statuses without them (``status`` returns the full record) and at
 * most ``PAGE_SIZE`` entries; ``next_offset`` continues the listing.
 */
export interface OperationPage {
  active: number;
  next_offset?: number | null;
  operations: OperationStatus[];
  /**
   * Interrupted rows: the backend may still hold their jobs.
   */
  outstanding?: number;
}
/**
 * Observation envelope of one operation; opaque references, safe errors.
 */
export interface OperationStatus {
  backend_reference?: string | null;
  error?: string | null;
  finished_at?: number | null;
  /**
   * The recorded start input, so a caller can run the operation again or vary it. Carried by ``status`` when it fits beside the result (``MAX_INPUT_ECHO_BYTES``); listings omit it.
   */
  input?: {
    [k: string]: JsonValue;
  } | null;
  input_digest: string;
  operation_id: string;
  progress?: number | null;
  queue_position?: number | null;
  result?: {
    [k: string]: JsonValue;
  } | null;
  stage?: string | null;
  stale: boolean;
  state: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'interrupted';
  submission: 'pending' | 'uncertain' | 'accepted';
  submitted_at: number;
  updated_at: number;
}
