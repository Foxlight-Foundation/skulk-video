import styled from 'styled-components';
import { motionTiming, sweep } from '../../theme/motion';
import type { ProgressBarProps } from './ProgressBar.types';

const Track = styled.div<{ $height: number }>`
  position: relative;
  height: ${({ $height }) => $height}px;
  border-radius: ${({ $height }) => $height / 2}px;
  background: ${({ theme }) => theme.color.line.card};
  overflow: hidden;
`;

// The fill width is a continuous value: an attrs style keeps styled-components
// from minting a class per percentage.
const Fill = styled.div.attrs<{ $height: number; $pct: number }>(({ $pct }) => ({
  style: { width: `${String($pct)}%` },
}))`
  height: 100%;
  border-radius: ${({ $height }) => $height / 2}px;
  background: ${({ theme }) => theme.color.gradient.progress};
  transition: width ${({ theme }) => theme.motion.slow} ${({ theme }) => theme.motion.ease};
`;

const Sweep = styled.div<{ $height: number }>`
  position: absolute;
  inset: 0;
  width: 32%;
  border-radius: ${({ $height }) => $height / 2}px;
  background: linear-gradient(90deg, rgba(242, 160, 61, 0), ${({ theme }) => theme.color.foxlight}, rgba(242, 160, 61, 0));
  animation: ${sweep} ${motionTiming.sweep} ease-in-out infinite;
`;

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/** Amber progress on a hairline track; indeterminate sweeps. */
export const ProgressBar = ({
  value = 0,
  indeterminate = false,
  height = 4,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: ProgressBarProps) => (
  <Track
    role="progressbar"
    aria-label={ariaLabel}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={indeterminate ? undefined : clamp(value)}
    $height={height}
    data-testid={testId}
  >
    {indeterminate ? (
      <Sweep $height={height} data-sweep />
    ) : (
      <Fill $height={height} $pct={clamp(value)} data-fill />
    )}
  </Track>
);
