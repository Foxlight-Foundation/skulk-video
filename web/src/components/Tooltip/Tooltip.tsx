import styled from 'styled-components';
import type { TooltipProps } from './Tooltip.types';

const Root = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: 6px 10px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  box-shadow: ${({ theme }) => theme.shadow.node};
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.text.heading};
  white-space: nowrap;
`;

const Shortcut = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
`;

/** Hover label with an optional mono shortcut; positioning is the caller's. */
export const Tooltip = ({ children, shortcut, id, 'data-testid': testId }: TooltipProps) => (
  <Root role="tooltip" id={id} data-testid={testId}>
    {children}
    {shortcut !== undefined && <Shortcut>{shortcut}</Shortcut>}
  </Root>
);
