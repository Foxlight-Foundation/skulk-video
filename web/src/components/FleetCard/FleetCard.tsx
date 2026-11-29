import styled from 'styled-components';
import { liveDot } from '../../theme/motion';
import type { FleetState } from '../FleetStatus';
import type { FleetCardProps } from './FleetCard.types';

const Root = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[5]};
  padding: 14px 16px;
  border-radius: ${({ theme }) => theme.radius['2xl']};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  font-family: ${({ theme }) => theme.font.sans};
`;

const Dot = styled.span<{ $state: FleetState }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: ${({ $state, theme }) =>
    $state === 'rendering' ? theme.color.foxlight : $state === 'offline' ? theme.color.danger : theme.color.starlight};
  animation: ${({ $state }) => ($state === 'rendering' ? liveDot : 'none')} 1.6s ${({ theme }) => theme.motion.ease} infinite;
`;

const Text = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
`;

const Title = styled.div`
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Summary = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.muted};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Details = styled.button`
  border: 0;
  padding: 0;
  background: transparent;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.starlight};
  cursor: pointer;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

/** The fleet in one card: its state, a headline, the hosts in a mono line, a way to the details. */
export const FleetCard = ({ state = 'ready', title, summary, onDetails, 'data-testid': testId }: FleetCardProps) => (
  <Root data-testid={testId} data-state={state}>
    <Dot aria-hidden $state={state} />
    <Text>
      <Title>{title}</Title>
      <Summary>{summary}</Summary>
    </Text>
    {onDetails !== undefined && (
      <Details type="button" onClick={onDetails}>
        Details
      </Details>
    )}
  </Root>
);
