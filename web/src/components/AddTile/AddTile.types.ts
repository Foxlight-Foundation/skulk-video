export interface AddTileProps {
  /** `+ New render`, `+ reference`. */
  label: string;
  onClick: () => void;
  /** The tile's shape; a 16:9 cell by default, square for asset grids, 4:3 beside the takes. */
  aspect?: '16:9' | '4:3' | '1:1';
  /** Reserve a gallery tile's caption foot beneath the frame, so the cell stands as tall as the tiles beside it. */
  captioned?: boolean;
  'data-testid'?: string;
}
