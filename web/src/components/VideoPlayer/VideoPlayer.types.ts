import type { Frame } from '../FramePicker/FramePicker.types';

export interface VideoPlayerProps {
  /** The render's frame, a ratio or the exact size; the viewport takes this shape so nothing is cropped. */
  aspect?: Frame;
  /** The clip. Without it the poster shows alone. */
  src?: string | undefined;
  /** Poster image URL behind the clip; a placeholder gradient otherwise. */
  poster?: string | undefined;
  /** Mono resolution and rate: `1344×768 · 24 FPS`. */
  resolution?: string | undefined;
  /** Frames per second, for frame stepping and the frame counter. */
  fps?: number;
  /** The clip's audio channels, as the render reported them. Unknown or none shows no mark. */
  channels?: number | null | undefined;
  /** Start playing as soon as the clip is mounted, for a player opened by a play control. */
  autoPlay?: boolean | undefined;
  /** A waveform of the clip's own sound under the stage, drawn from the clip and seeking it. */
  waveform?: boolean | undefined;
  /** Whether the clip loops. */
  loop?: boolean;
  onLoopChange?: ((loop: boolean) => void) | undefined;
  /** Accessible name: `Take 1`. */
  'aria-label'?: string;
  'data-testid'?: string;
}
