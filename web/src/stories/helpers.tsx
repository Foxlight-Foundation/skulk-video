import styled, { css } from 'styled-components';

export const Stage = styled.div<{ $width?: string | undefined; $height?: string | undefined; $relative?: boolean }>`
  width: ${({ $width }) => $width ?? 'auto'};
  height: ${({ $height }) => $height ?? 'auto'};
  ${({ $relative }) =>
    $relative &&
    css`
      position: relative;
    `}
`;

export const Grid = styled.div<{ $columns: number; $width?: string | undefined }>`
  display: grid;
  grid-template-columns: repeat(${({ $columns }) => $columns}, 1fr);
  gap: ${({ theme }) => theme.space[3]};
  width: ${({ $width }) => $width ?? 'auto'};
`;

export const Corner = styled.span<{ $left: number; $top: number }>`
  position: absolute;
  left: ${({ $left }) => $left}px;
  top: ${({ $top }) => $top}px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: 9px;
  color: ${({ theme }) => theme.color.text.label};
`;

/** A mono body row for node stories. */
export const MonoRow = styled.div`
  padding: 10px 12px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.body};
`;

/** A card-shaped frame to hang ports on in stories. */
export const NodeFrame = styled.div`
  position: relative;
  width: 180px;
  height: 60px;
  margin: 0 80px;
  border: 1px solid ${({ theme }) => theme.color.line.card};
  border-radius: ${({ theme }) => theme.radius['2xl']};
`;

/** A block-level svg stage for wire stories. */
export const Svg = styled.svg`
  display: block;
`;

/** Rounded clipping for a player story. */
export const Rounded = styled.div<{ $width: string }>`
  width: ${({ $width }) => $width};
  border-radius: ${({ theme }) => theme.radius.card};
  overflow: hidden;
`;

/** Quiet text beneath a prompt surface in stories. */
export const Beneath = styled.div`
  padding: 10px 28px 20px;
  color: ${({ theme }) => theme.color.text.muted};
  font-size: ${({ theme }) => theme.font.size.bodySm};
`;
