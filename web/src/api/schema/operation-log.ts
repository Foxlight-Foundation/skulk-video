// GENERATED from schemas/video-studio-operation-log-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * One offset-addressed slice of an operation's bounded log.
 */
export interface OperationLog {
  next_offset: number;
  offset: number;
  operation_id: string;
  text: string;
  truncated: boolean;
}
