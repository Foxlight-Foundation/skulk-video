import styled, { css } from 'styled-components';
import { backgroundImage } from '../backgroundImage';
import type { AddAssetProps, AssetKind, AssetTileProps } from './AssetTile.types';

const Tile = styled.button.attrs<{ $kind: AssetKind; $url: string | undefined; $selected: boolean }>(({ $url }) => backgroundImage($url))`
  aspect-ratio: 1;
  width: 100%;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 0;
  padding: 0;
  position: relative;
  cursor: pointer;
  background-size: cover;
  background-position: center;
  box-shadow: ${({ $selected, theme }) => ($selected ? `0 0 0 2px ${theme.color.foxlight}` : 'none')};
  ${({ $kind, theme }) =>
    $kind === 'render'
        ? css`
            background-image: linear-gradient(135deg, #f3d9a8, #4a5b87 60%, #1b2440);
          `
        : $kind === 'audio'
        ? css`
            background-image: repeating-linear-gradient(90deg, ${theme.color.starlightDeep} 0 2px, ${theme.color.ridge3} 2px 6px);
          `
        : css`
            background-image: linear-gradient(135deg, #f6d8a4, #c9762a 60%, #3b3f6b);
          `}
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Tag = styled.span`
  position: absolute;
  left: 5px;
  bottom: 4px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: 8.5px;
  color: #fff;
  background: rgba(0, 0, 0, 0.4);
  padding: 1px 4px;
  border-radius: 3px;
  text-transform: uppercase;
`;

const Add = styled.button`
  aspect-ratio: 1;
  width: 100%;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px dashed ${({ theme }) => theme.color.line.strong};
  background: transparent;
  color: ${({ theme }) => theme.color.text.muted};
  font-size: 18px;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.color.fill.hover};
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/** Square library tile with a mono type tag; an amber ring when selected. */
export const AssetTile = ({ kind = 'image', label, thumbnail, selected = false, name, onClick, 'data-testid': testId }: AssetTileProps) => (
  <Tile
    type="button"
    aria-label={name}
    aria-pressed={selected}
    $kind={kind}
    $url={thumbnail}
    $selected={selected}
    onClick={onClick}
    disabled={onClick === undefined}
    data-testid={testId}
  >
    <Tag aria-hidden>{label ?? kind}</Tag>
  </Tile>
);

/** The dashed add tile at the end of the library. */
export const AddAsset = ({ onClick, 'data-testid': testId }: AddAssetProps) => (
  <Add type="button" aria-label="Add asset" onClick={onClick} data-testid={testId}>
    +
  </Add>
);
