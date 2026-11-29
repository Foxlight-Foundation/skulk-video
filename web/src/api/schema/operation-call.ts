// GENERATED from schemas/video-studio-operation-call-v1.json by tools/generate-api-types.ts; do not edit.

export type JsonValue = unknown;

/**
 * One verb of the operation contract; the dispatcher checks authority.
 */
export interface OperationCall {
  input?: {
    [k: string]: JsonValue;
  } | null;
  offset?: number | null;
  op: 'start' | 'status' | 'cancel' | 'list' | 'log' | 'plan';
  operation_id?: string | null;
}
