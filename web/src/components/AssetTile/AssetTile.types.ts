export type AssetKind = 'image' | 'clip' | 'audio' | 'render' | 'data';

export interface AssetTileProps {
  kind?: AssetKind;
  /** Mono tag in the corner; the kind by default: `clip · 6s`. */
  label?: string | undefined;
  /** Thumbnail URL; a placeholder by kind otherwise. */
  thumbnail?: string | undefined;
  selected?: boolean;
  /** Accessible name: the asset's file name. */
  name: string;
  onClick?: (() => void) | undefined;
  'data-testid'?: string;
}

export interface AddAssetProps {
  onClick: () => void;
  'data-testid'?: string;
}
