import styled from 'styled-components';
import type { TakesControlProps } from './TakesControl.types';

const Root = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
  font-family: ${({ theme }) => theme.font.mono};
`;

const Step = styled.button`
  width: 24px;
  height: 24px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: transparent;
  font-family: inherit;
  font-size: ${({ theme }) => theme.font.monoSize.slate};
  color: ${({ theme }) => theme.color.text.body};
  cursor: pointer;
  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Value = styled.output`
  min-width: 28px;
  text-align: center;
  font-size: ${({ theme }) => theme.font.monoSize.slate};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Note = styled.span`
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
`;

/** How many takes to start at once; more than one is a seed sweep. */
export const TakesControl = ({ value, onChange, max = 8, 'data-testid': testId }: TakesControlProps) => (
  <Root role="group" aria-label="Takes" data-testid={testId}>
    <Step
      type="button"
      aria-label="Fewer takes"
      disabled={value <= 1}
      onClick={() => {
        onChange(Math.max(1, value - 1));
      }}
    >
      −
    </Step>
    <Value aria-live="polite">×{value}</Value>
    <Step
      type="button"
      aria-label="More takes"
      disabled={value >= max}
      onClick={() => {
        onChange(Math.min(max, value + 1));
      }}
    >
      +
    </Step>
    {value > 1 && <Note>seed sweep</Note>}
  </Root>
);
