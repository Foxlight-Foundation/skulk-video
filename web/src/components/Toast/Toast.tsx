import styled from 'styled-components';
import type { ToastProps, ToastTone } from './Toast.types';

const Root = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space[5]};
  align-items: flex-start;
  width: 360px;
  max-width: 100%;
  padding: 12px 14px;
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  box-shadow: ${({ theme }) => theme.shadow.pop};
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Dot = styled.span<{ $tone: ToastTone }>`
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 50%;
  background: ${({ $tone, theme }) =>
    $tone === 'live' ? theme.color.foxlight : $tone === 'danger' ? theme.color.danger : theme.color.starlight};
`;

const Text = styled.div`
  flex: 1;
  min-width: 0;
`;

const Title = styled.div`
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
`;

const Body = styled.div`
  margin-top: 2px;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: ${({ theme }) => theme.font.lineHeight.body};
  color: ${({ theme }) => theme.color.text.muted};
`;

const Action = styled.button`
  border: 0;
  background: transparent;
  padding: 0;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.starlight};
  cursor: pointer;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

const Close = styled.button`
  flex: none;
  border: 0;
  background: transparent;
  padding: 0 2px;
  font-size: ${({ theme }) => theme.font.size.body};
  line-height: 1;
  color: ${({ theme }) => theme.color.text.label};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

/**
 * A notice: a dot in the tone, a title, one quiet line, one action, and a
 * close control. A refusal is announced as an alert; anything else politely.
 */
export const Toast = ({ tone = 'info', title, body, action, onAction, onDismiss, 'data-testid': testId }: ToastProps) => (
  <Root role={tone === 'danger' ? 'alert' : 'status'} data-testid={testId} data-tone={tone}>
    <Dot $tone={tone} aria-hidden />
    <Text>
      <Title>{title}</Title>
      {body !== undefined && <Body>{body}</Body>}
    </Text>
    {action !== undefined && onAction !== undefined && (
      <Action type="button" onClick={onAction}>
        {action}
      </Action>
    )}
    {onDismiss !== undefined && (
      <Close type="button" aria-label={`Close: ${title}`} onClick={onDismiss}>
        ×
      </Close>
    )}
  </Root>
);
