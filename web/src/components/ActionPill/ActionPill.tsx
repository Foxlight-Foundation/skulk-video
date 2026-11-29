import styled from 'styled-components';
import type { ActionPillProps, ActionPillTone } from './ActionPill.types';

const Root = styled.button<{ $tone: ActionPillTone }>`
  padding: 5px 10px;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 1px solid ${({ $tone, theme }) => ($tone === 'foxlight' ? theme.color.line.live : theme.color.line.strong)};
  background: transparent;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  text-transform: uppercase;
  color: ${({ $tone, theme }) => ($tone === 'foxlight' ? theme.color.foxlight : theme.color.starlight)};
  cursor: pointer;
  white-space: nowrap;
  &:hover:not(:disabled) {
    background: ${({ $tone, theme }) => ($tone === 'foxlight' ? theme.color.fill.live : theme.color.fill.hover)};
  }
  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/** An outlined mono pill that acts: placement and eviction on a host row. */
export const ActionPill = ({ tone = 'starlight', children, disabled = false, onClick, 'aria-label': ariaLabel, 'data-testid': testId }: ActionPillProps) => (
  <Root type="button" $tone={tone} disabled={disabled} onClick={onClick} aria-label={ariaLabel} data-testid={testId} data-tone={tone}>
    {children}
  </Root>
);
