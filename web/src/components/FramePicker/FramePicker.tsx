import { useId } from 'react';
import styled from 'styled-components';
import type { AspectRatio, FramePickerProps } from './FramePicker.types';

/** Proportional boxes, in pixels, for each ratio. */
const boxes: Record<AspectRatio, readonly [number, number]> = {
  '16:9': [38, 22],
  '9:16': [22, 38],
  '1:1': [28, 28],
  '4:3': [34, 26],
};

const ratios = Object.keys(boxes) as AspectRatio[];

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

const Row = styled.fieldset`
  display: flex;
  gap: ${({ theme }) => theme.space[2]};
  margin: ${({ theme }) => theme.space[3]} 0 0;
  padding: 0;
  border: 0;
  align-items: flex-end;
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

const Box = styled.label<{ $w: number; $h: number; $on: boolean }>`
  position: relative;
  width: ${({ $w }) => $w}px;
  height: ${({ $h }) => $h}px;
  border-radius: ${({ theme }) => theme.radius.xs};
  border: 1.5px solid ${({ $on, theme }) => ($on ? theme.color.foxlight : theme.color.line.strong)};
  background: transparent;
  cursor: pointer;
  color: ${({ $on, theme }) => ($on ? theme.color.foxlight : theme.color.text.muted)};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: 8.5px;
  display: flex;
  align-items: center;
  justify-content: center;
  &:has(input:focus-visible) {
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Size = styled.div`
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
  margin-top: ${({ theme }) => theme.space[3]};
`;

/**
 * Aspect ratio as proportional boxes; the chosen one is amber and labelled.
 * Native radios underneath, so the arrow keys move the choice.
 */
export const FramePicker = ({ value, size, onChange, 'data-testid': testId }: FramePickerProps) => {
  const name = useId();
  return (
    <Root data-testid={testId}>
      <Label>Frame</Label>
      <Row>
        <Legend>Frame</Legend>
        {ratios.map((ratio) => {
          const [w, h] = boxes[ratio];
          const on = ratio === value;
          return (
            <Box key={ratio} $w={w} $h={h} $on={on}>
              <Radio
                type="radio"
                name={name}
                value={ratio}
                aria-label={ratio}
                checked={on}
                onChange={() => {
                  onChange(ratio);
                }}
              />
              {on ? ratio : null}
            </Box>
          );
        })}
      </Row>
      {size !== undefined && <Size>{size} · card default</Size>}
    </Root>
  );
};
