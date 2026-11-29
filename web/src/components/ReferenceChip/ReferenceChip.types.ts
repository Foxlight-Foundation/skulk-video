export type ReferenceKind = 'image' | 'audio' | 'clip' | 'data';

export interface ReferenceChipProps {
  /** File name of the referenced asset. */
  name: string;
  /** Its role on the shot: `start`, `end`, `audio ref`, `style`, or a time such as `3 s`. */
  role?: string | undefined;
  kind?: ReferenceKind;
  /** Thumbnail URL for images and clips; a placeholder gradient otherwise. */
  thumbnail?: string | undefined;
  onRemove?: (() => void) | undefined;
  'data-testid'?: string;
}

export interface AddReferenceProps {
  onClick: () => void;
  label?: string;
  'data-testid'?: string;
}
