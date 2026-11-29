import styled from 'styled-components';
import type { EmptyStateProps } from './EmptyState.types';

const Root = styled.div<{ $dashed: boolean }>`
  border-radius: ${({ theme }) => theme.radius.card};
  border: 1px ${({ $dashed, theme }) => ($dashed ? `dashed ${theme.color.line.strong}` : `solid ${theme.color.line.card}`)};
  background: ${({ $dashed, theme }) => ($dashed ? 'transparent' : theme.color.surface.card)};
  padding: 34px 28px;
  text-align: center;
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Title = styled.div`
  font-size: ${({ theme }) => theme.font.size.title};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
`;

const Body = styled.div`
  margin-top: ${({ theme }) => theme.space[2]};
  font-size: ${({ theme }) => theme.font.size.body};
  line-height: 1.5;
  color: ${({ theme }) => theme.color.text.muted};
`;

const Action = styled.button`
  margin-top: ${({ theme }) => theme.space[7]};
  padding: 9px 16px;
  border-radius: ${({ theme }) => theme.radius.xl};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: transparent;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.text.body};
  cursor: pointer;
  &:hover {
    border-color: ${({ theme }) => theme.color.line.strong};
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/** Empty region: quiet, one optional action; dashed for drop targets. */
export const EmptyState = ({ title, body, action, onAction, dashed = false, 'data-testid': testId }: EmptyStateProps) => (
  <Root $dashed={dashed} data-testid={testId}>
    <Title>{title}</Title>
    {body !== undefined && <Body>{body}</Body>}
    {action !== undefined && onAction !== undefined && (
      <Action type="button" onClick={onAction}>
        {action}
      </Action>
    )}
  </Root>
);
