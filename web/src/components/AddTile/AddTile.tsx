import styled from 'styled-components';
import { tileCaption } from '../tileCaption';
import type { AddTileProps } from './AddTile.types';

const Root = styled.button`
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 0;
  border-radius: ${({ theme }) => theme.radius.xl};
  border: 1px dashed ${({ theme }) => theme.color.line.strong};
  background: transparent;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.text.muted};
  cursor: pointer;
  &:hover {
    border-color: ${({ theme }) => theme.color.starlight};
    color: ${({ theme }) => theme.color.text.body};
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Frame = styled.span<{ $aspect: '16:9' | '4:3' | '1:1' }>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: ${({ $aspect }) => $aspect.replace(':', ' / ')};
`;

/* The same foot as a gallery tile, holding nothing, so the cell is as tall. */
const Foot = styled.span`
  display: block;
  width: 100%;
  ${tileCaption}
  &::before {
    content: '\\00a0';
  }
`;

/** A dashed cell at the end of a grid that adds one more. */
export const AddTile = ({ label, onClick, aspect = '16:9', captioned = false, 'data-testid': testId }: AddTileProps) => (
  <Root type="button" onClick={onClick} data-testid={testId}>
    <Frame $aspect={aspect}>{label}</Frame>
    {captioned && <Foot aria-hidden />}
  </Root>
);
