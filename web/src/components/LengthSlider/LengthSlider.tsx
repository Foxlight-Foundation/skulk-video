import type { ChangeEvent } from 'react';
import styled from 'styled-components';
import { frameCount } from './frames';
import type { LengthSliderProps } from './LengthSlider.types';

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

const Track = styled.div`
  position: relative;
  height: 3px;
  border-radius: 2px;
  background: ${({ theme }) => theme.color.line.card};
  margin-top: ${({ theme }) => theme.space[4]};
`;

const Fill = styled.div.attrs<{ $pct: number }>(({ $pct }) => ({
  style: { width: `${String($pct)}%` },
}))`
  height: 100%;
  border-radius: 2px;
  background: ${({ theme }) => theme.color.starlight};
`;

const Thumb = styled.div.attrs<{ $pct: number }>(({ $pct }) => ({
  style: { left: `${String($pct)}%` },
}))`
  position: absolute;
  top: 50%;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: ${({ theme }) => theme.color.text.heading};
  transform: translate(-50%, -50%);
  pointer-events: none;
`;

const Input = styled.input`
  position: absolute;
  inset: -8px;
  width: 100%;
  opacity: 0;
  cursor: pointer;
  margin: 0;
  &:focus-visible + [data-thumb] {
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

/** Clip length in seconds with the derived frame count; a native range underneath. */
export const LengthSlider = ({ value, min = 4, max = 15, fps = 24, grid, onChange, 'data-testid': testId }: LengthSliderProps) => {
  const clamped = Math.min(max, Math.max(min, value));
  const pct = max === min ? 0 : ((clamped - min) / (max - min)) * 100;
  return (
    <Root data-testid={testId}>
      <Label>Length</Label>
      <Value>
        <b>{clamped}</b>
        <span>
          s · {frameCount(clamped, fps, grid)} fr
        </span>
      </Value>
      <Track>
        <Fill $pct={pct} />
        <Input
          type="range"
          min={min}
          max={max}
          step={1}
          value={clamped}
          aria-label="Length in seconds"
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            onChange(Number(event.target.value));
          }}
        />
        <Thumb data-thumb $pct={pct} />
      </Track>
      <Bounds>
        <span>{min}</span>
        <span>{max}</span>
      </Bounds>
    </Root>
  );
};
