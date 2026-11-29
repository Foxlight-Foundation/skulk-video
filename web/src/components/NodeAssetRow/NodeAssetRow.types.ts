export interface NodeAssetRowProps {
  /** File name: `keyframe_dawn.png`. */
  name: string;
  /** Mono kind tag: `IMG`, `AUD`, `CLIP`. */
  tag: string;
  /** What the source is to the shot: `start`, `source clip`, `motion paths`. */
  role?: string | undefined;
  /** Thumbnail URL; a quiet frame otherwise. */
  thumbnail?: string | undefined;
  'data-testid'?: string;
}
