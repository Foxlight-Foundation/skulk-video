import styled, { css } from 'styled-components';
import { liveDot, motionTiming } from '../../theme/motion';
import type { FleetHost, FleetPopoverProps } from './FleetPopover.types';

const Root = styled.div`
  width: 360px;
  max-width: 100%;
  border-radius: ${({ theme }) => theme.radius['2xl']};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  box-shadow: ${({ theme }) => theme.shadow.pop};
  overflow: hidden;
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Head = styled.div`
  padding: 10px 14px;
  border-bottom: 1px solid ${({ theme }) => theme.color.line.hair};
  display: flex;
  justify-content: space-between;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  text-transform: uppercase;
  & > :first-child {
    letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
    color: ${({ theme }) => theme.color.text.muted};
  }
  & > :last-child {
    color: ${({ theme }) => theme.color.text.label};
  }
`;

const List = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
`;

const Row = styled.li`
  padding: 12px 14px;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[5]};
  & + & {
    border-top: 1px solid ${({ theme }) => theme.color.line.hair};
  }
`;

const Dot = styled.span<{ $tone: 'live' | 'idle' | 'off' }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $tone, theme }) =>
    $tone === 'live' ? theme.color.foxlight : $tone === 'off' ? theme.color.text5 : theme.color.starlight};
  ${({ $tone }) =>
    $tone === 'live' &&
    css`
      animation: ${liveDot} ${motionTiming.liveDot} infinite;
    `}
`;

const Facts = styled.div`
  flex: 1;
  min-width: 0;
`;

const Name = styled.div`
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  & > span {
    font-family: ${({ theme }) => theme.font.mono};
    font-size: ${({ theme }) => theme.font.monoSize.label};
    font-weight: ${({ theme }) => theme.font.weight.regular};
    color: ${({ theme }) => theme.color.text.label};
    margin-left: ${({ theme }) => theme.space[2]};
  }
`;

const Detail = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.muted};
  margin-top: 2px;
`;

const Job = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.foxlight};
  text-transform: uppercase;
`;

const Offline = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text5};
  text-transform: uppercase;
`;

const Place = styled.button`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.starlight};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  border-radius: ${({ theme }) => theme.radius.pill};
  padding: 4px 9px;
  background: transparent;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

// Offline wins over a retained job: a host that dropped mid-render is not live.
const tone = (host: FleetHost): 'live' | 'idle' | 'off' =>
  host.offline === true ? 'off' : host.job !== undefined ? 'live' : 'idle';

/** The hosts, revealed from the fleet status: what each runs, holds, and can take. */
export const FleetPopover = ({ hosts, placeLabel = 'Place MiniMax H3', onPlace, 'data-testid': testId }: FleetPopoverProps) => {
  const rendering = hosts.filter((host) => tone(host) === 'live').length;
  return (
    <Root role="dialog" aria-label="Fleet" data-testid={testId}>
      <Head>
        <span>Fleet</span>
        <span>
          {hosts.length} hosts · {rendering} rendering
        </span>
      </Head>
      <List>
        {hosts.map((host) => (
          <Row key={host.name}>
            <Dot aria-hidden $tone={tone(host)} />
            <Facts>
              <Name>
                {host.name}
                <span>{host.backend}</span>
              </Name>
              <Detail>
                {host.resident !== undefined ? `${host.resident} resident` : 'nothing placed'}
                {host.vram !== undefined && ` · ${host.vram}`}
              </Detail>
            </Facts>
            {host.offline === true ? (
              <Offline>offline</Offline>
            ) : host.job !== undefined ? (
              <Job>{host.job}</Job>
            ) : (
              // Placement is offered where there is room for it: an idle host
              // holding a model already shows what it holds.
              host.resident === undefined &&
              onPlace !== undefined && (
                <Place
                  type="button"
                  onClick={() => {
                    onPlace(host);
                  }}
                >
                  {placeLabel}
                </Place>
              )
            )}
          </Row>
        ))}
      </List>
    </Root>
  );
};
