import { useId } from 'react';
import styled from 'styled-components';
import type { StepsControlProps } from './StepsControl.types';

const Root = styled.div`
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  padding: 12px 14px;
  font-family: ${({ theme }) => theme.font.mono};
`;

const Label = styled.div`
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Value = styled.div`
  display: flex;
  align-items: baseline;
  gap: ${({ theme }) => theme.space[2]};
  margin-top: ${({ theme }) => theme.space[2]};
  & > b {
    font-weight: ${({ theme }) => theme.font.weight.regular};
    font-size: ${({ theme }) => theme.font.monoSize.number};
    color: ${({ theme }) => theme.color.text.heading};
  }
  & > span {
    font-size: ${({ theme }) => theme.font.monoSize.value};
    color: ${({ theme }) => theme.color.text.label};
  }
`;

const Bar = styled.fieldset`
  display: flex;
  gap: ${({ theme }) => theme.space[1]};
  margin: ${({ theme }) => theme.space[4]} 0 0;
  padding: 0;
  border: 0;
`;

const Legend = styled.legend`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
`;

const Radio = styled.input`
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
  margin: 0;
`;

const Step = styled.label<{ $on: boolean }>`
  position: relative;
  flex: 1;
  height: 6px;
  border-radius: 2px;
  cursor: pointer;
  background: ${({ $on, theme }) => ($on ? theme.color.foxlight : theme.color.line.card)};
  &:has(input:focus-visible) {
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Bounds = styled.div`
  display: flex;
  justify-content: space-between;
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  color: ${({ theme }) => theme.color.text5};
  margin-top: ${({ theme }) => theme.space[2]};
`;

/**
 * Sampling steps as a segmented bar; the fast adapter up to four. Native
 * radios underneath, so the arrow keys move the choice.
 */
export const StepsControl = ({ value, max = 8, fastUpTo = 4, onChange, 'data-testid': testId }: StepsControlProps) => {
  const clamped = Math.min(max, Math.max(1, value));
  const name = useId();
  return (
    <Root data-testid={testId}>
      <Label>Steps</Label>
      <Value>
        <b>{clamped}</b>
        <span>{clamped <= fastUpTo ? 'fastest · adapter' : 'full'}</span>
      </Value>
      <Bar>
        <Legend>Steps</Legend>
        {Array.from({ length: max }, (_, index) => {
          const steps = index + 1;
          return (
            <Step key={steps} $on={steps <= clamped}>
              <Radio
                type="radio"
                name={name}
                value={steps}
                aria-label={`${String(steps)} steps`}
                checked={steps === clamped}
                onChange={() => {
                  onChange(steps);
                }}
              />
            </Step>
          );
        })}
      </Bar>
      <Bounds>
        <span>fast</span>
        <span>full · {max}</span>
      </Bounds>
    </Root>
  );
};
