import { css } from 'styled-components';

/**
 * The foot of a gallery tile: its padding and type. Shared with the add
 * cell, which reserves the same foot so it stands the same height as the
 * tiles beside it.
 */
export const tileCaption = css`
  padding: 9px 11px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  line-height: ${({ theme }) => theme.font.lineHeight.tight};
`;
