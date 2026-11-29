import styled, { css } from 'styled-components';
import { liveDot, motionTiming } from '../../theme/motion';
import { ProgressBar } from '../ProgressBar';
import type { JobCardProps, JobStatus } from './JobCard.types';

const Root = styled.article<{ $status: JobStatus }>`
  position: relative;
  overflow: hidden;
  border-radius: ${({ theme }) => theme.radius.card};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid
    ${({ $status, theme }) =>
      $status === 'running'
        ? theme.color.line.live
        : $status === 'failed'
          ? theme.color.line.danger
          : theme.color.line.card};
  padding: 18px 22px;
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Rail = styled.span<{ $status: JobStatus }>`
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: ${({ $status, theme }) =>
    $status === 'running' ? theme.color.foxlight : $status === 'failed' ? theme.color.danger : theme.color.text5};
`;

const Head = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: ${({ theme }) => theme.space[5]};
`;

const Title = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  min-width: 0;
`;

const Dot = styled.span<{ $status: JobStatus }>`
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $status, theme }) =>
    $status === 'running' ? theme.color.foxlight : $status === 'failed' ? theme.color.danger : theme.color.text3};
  ${({ $status }) =>
    $status === 'running' &&
    css`
      animation: ${liveDot} ${motionTiming.liveDot} infinite;
    `}
`;

const Name = styled.span`
  font-size: ${({ theme }) => theme.font.size.bodyLg};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
`;

const Meta = styled.span<{ $danger?: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ $danger, theme }) => ($danger ? theme.color.danger : theme.color.text.muted)};
  white-space: nowrap;
`;

const Progress = styled.div`
  margin-top: ${({ theme }) => theme.space[6]};
`;

const Foot = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: ${({ theme }) => theme.space[5]};
`;

const Next = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.label};
`;

const Cancel = styled.button`
  border: 0;
  background: transparent;
  padding: 0;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.color.danger};
  cursor: pointer;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

const Retry = styled.button`
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: transparent;
  border-radius: ${({ theme }) => theme.radius.md};
  padding: 5px 10px;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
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

const timing = (elapsed?: string, eta?: string, host?: string) =>
  [elapsed, eta, host].filter((part) => part !== undefined).join(' · ');

/**
 * A render job in progress, queued, or failed. Running: amber rail, live dot,
 * progress and Cancel. Queued: Cancel when offered. Failed: red rail, the reason in the stage slot, Retry.
 */
export const JobCard = ({
  title,
  stage,
  pct = 0,
  elapsed,
  eta,
  host,
  next,
  status = 'running',
  retryLabel = 'Retry',
  onCancel,
  onRetry,
  'data-testid': testId,
}: JobCardProps) => {
  const facts = timing(elapsed, eta, host);
  return (
    <Root $status={status} data-testid={testId} data-status={status} aria-label={title}>
      <Rail $status={status} aria-hidden />
      <Head>
        <Title>
          <Dot $status={status} aria-hidden />
          <Name>{title}</Name>
          {stage !== undefined && <Meta $danger={status === 'failed'}>{stage}</Meta>}
        </Title>
        {facts !== '' && <Meta>{facts}</Meta>}
      </Head>
      {status === 'running' && (
        <Progress>
          <ProgressBar value={pct} aria-label={`${title} progress`} />
        </Progress>
      )}
      {(next !== undefined || status !== 'queued' || onCancel !== undefined) && (
        <Foot>
          <Next>{next}</Next>
          {(status === 'running' || status === 'queued') && onCancel !== undefined && (
            <Cancel type="button" onClick={onCancel}>
              Cancel
            </Cancel>
          )}
          {status === 'failed' && onRetry !== undefined && (
            <Retry type="button" onClick={onRetry}>
              {retryLabel}
            </Retry>
          )}
        </Foot>
      )}
    </Root>
  );
};
