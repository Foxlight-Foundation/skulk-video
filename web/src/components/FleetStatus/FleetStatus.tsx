import styled, { css } from 'styled-components';
import { liveDot, motionTiming } from '../../theme/motion';
import type { FleetState, FleetStatusProps } from './FleetStatus.types';
import { fleetLabel } from './label';

const Root = styled.button<{ $state: FleetState }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: 6px 12px;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 1px solid
    ${({ $state, theme }) =>
      $state === 'rendering' ? theme.color.line.live : $state === 'offline' ? theme.color.line.danger : theme.color.line.control};
  background: ${({ $state, theme }) => ($state === 'rendering' ? theme.color.fill.live : 'rgba(13, 18, 38, 0.7)')};
  cursor: pointer;
  color: ${({ $state, theme }) =>
    $state === 'rendering' ? theme.color.foxlight : $state === 'offline' ? theme.color.danger : theme.color.starlight};
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Dot = styled.span<{ $pulse: boolean }>`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  ${({ $pulse }) =>
    $pulse &&
    css`
      animation: ${liveDot} ${motionTiming.liveDot} ease-in-out infinite;
    `}
`;

const Label = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  text-transform: uppercase;
`;

/** Top-bar fleet status word, the only place the fleet lives by default. */
const Meta = styled.span`
  margin-left: ${({ theme }) => theme.space[5]};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.muted};
`;

/** The fleet's word in the top bar, a pill that opens the popover; a quiet fact may sit beside it. */
export const FleetStatus = ({ state = 'ready', queued = 0, hosts = 0, host, meta, onClick, 'data-testid': testId }: FleetStatusProps) => (
  <>
    <Root type="button" $state={state} onClick={onClick} aria-haspopup="dialog" data-testid={testId} data-state={state}>
      <Dot aria-hidden $pulse={state === 'rendering'} />
      <Label>{fleetLabel(state, queued, hosts, host)}</Label>
    </Root>
    {meta !== undefined && <Meta>{meta}</Meta>}
  </>
);
