import type { Frame } from '../FramePicker/FramePicker.types';

/** `queued` waits its turn; `cancelled` was stopped; `uncertain` may not have started; `removed` had its clip removed to make room; `failed` ended in error. */
export type RenderStatus = 'succeeded' | 'failed' | 'running' | 'queued' | 'cancelled' | 'uncertain' | 'removed';

export interface RenderCardProps {
  /** The prompt, or a name for compact tiles: `Rain street · 15 s`. */
  title: string;
  /** Mono facts under the title: `768² · seed 7 · 2 min 01 s`. */
  meta?: string | undefined;
  /** Mono corner tag on the frame: `TAKE 1 · 4.46 s`. */
  tag?: string | undefined;
  status?: RenderStatus;
  /** While running: the mono stage on the frame, `sampling · step 2 of 4`. */
  stage?: string | undefined;
  /** While running: progress 0 to 100, drawn on the frame. */
  pct?: number | undefined;
  /** While running or queued: the mono estimate in the caption, `about 4 min left`. */
  eta?: string | undefined;
  /** A take the person kept: a `KEPT` tag on a tile; its clip is never removed to make room. */
  kept?: boolean;
  /** The best take: a `★ BEST` corner tag in amber. */
  starred?: boolean;
  /** `lg` is the hero with play and actions; `sm` a grid tile. */
  size?: 'lg' | 'sm';
  /** Thumbnail URL for the frame; a placeholder gradient otherwise. */
  thumbnail?: string | undefined;
  /** The render's frame, a ratio or the exact size; the thumbnail shows whole in it. */
  aspect?: Frame;
  /** Mono failure text on the frame: `FAILED · OOM`. */
  failure?: string;
  /** The finished clip. With one, the hero's play control plays it here instead of opening the take. */
  src?: string | undefined;
  /** The clip's audio channels, passed through to the player. */
  channels?: number | null | undefined;
  /** Frames per second, passed through to the player. */
  fps?: number | undefined;
  onOpen?: (() => void) | undefined;
  onSameSeed?: (() => void) | undefined;
  /** Deletes the take, asked once. Absent while the take is still running. */
  onDelete?: (() => Promise<unknown>) | undefined;
  'data-testid'?: string;
}
