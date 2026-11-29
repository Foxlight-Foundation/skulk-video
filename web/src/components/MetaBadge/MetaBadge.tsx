import styled from 'styled-components';
import type { MetaBadgeProps } from './MetaBadge.types';

const Root = styled.span`
  display: inline-block;
  padding: 3px 8px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.fill.hover};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.starlight};
  text-transform: uppercase;
  white-space: nowrap;
`;

/** A mono starlight badge of facts beside a title or trail. */
export const MetaBadge = ({ children, 'data-testid': testId }: MetaBadgeProps) => <Root data-testid={testId}>{children}</Root>;
