import styled, { css } from 'styled-components';
import { liveDot, motionTiming } from '../../theme/motion';
import type { PillStatus, StatusPillProps } from './StatusPill.types';

const Root = styled.span<{ $status: PillStatus }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
  padding: 5px 10px;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 1px solid
    ${({ $status, theme }) =>
      $status === 'running'
        ? theme.color.line.live
        : $status === 'failed'
          ? theme.color.line.danger
          : theme.color.line.control};
  background: ${({ $status, theme }) => ($status === 'running' ? theme.color.fill.live : 'transparent')};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${({ $status, theme }) => ($status === 'resident' ? theme.color.text3 : theme.color.status[$status])};
`;

const Dot = styled.span<{ $pulse: boolean }>`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  ${({ $pulse, theme }) =>
    $pulse &&
    css`
      animation: ${liveDot} ${motionTiming.liveDot} ${theme.motion.ease} infinite;
    `}
`;

/** Mono status pill with a coloured dot; running pulses amber. */
export const StatusPill = ({ status = 'queued', label, live, 'data-testid': testId }: StatusPillProps) => {
  const pulse = live ?? status === 'running';
  return (
    <Root $status={status} data-testid={testId} data-status={status}>
      {status !== 'resident' && <Dot aria-hidden $pulse={pulse} data-pulse={pulse ? '' : undefined} />}
      {label ?? status}
    </Root>
  );
};
