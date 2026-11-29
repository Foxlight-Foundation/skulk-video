// GENERATED from schemas/video-studio-render-result-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * Where a finished clip lives; paths are inside the studio's own root.
 */
export interface RenderResult {
  audio_channels?: number | null;
  audio_sample_rate?: number | null;
  fps: number;
  frame_count: number;
  height: number;
  job_id: string;
  seconds: number;
  seconds_per_step?: number | null;
  sha256: string;
  size_bytes: number;
  steps?: number | null;
  thumbnail_path?: string | null;
  total_generation_time?: number | null;
  video_path: string;
  width: number;
}
