import { useId } from 'react';
import styled from 'styled-components';
import type { SegmentedControlProps } from './SegmentedControl.types';

const Group = styled.fieldset<{ $sm: boolean; $pill: boolean }>`
  display: inline-flex;
  gap: 2px;
  margin: 0;
  border: 0;
  background: ${({ theme }) => theme.color.fill.hover};
  border-radius: ${({ $sm, $pill, theme }) => ($pill ? theme.radius.pill : $sm ? theme.radius.md : theme.radius.lg)};
  padding: 3px;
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

const Segment = styled.label<{ $sm: boolean; $on: boolean; $pill: boolean }>`
  position: relative;
  padding: ${({ $sm }) => ($sm ? '5px 11px' : '6px 12px')};
  border-radius: ${({ $sm, $pill, theme }) => ($pill ? theme.radius.pill : $sm ? theme.radius.sm : theme.radius.md)};
  cursor: pointer;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ $sm, theme }) => ($sm ? '12px' : theme.font.size.bodySm)};
  font-weight: ${({ $on, theme }) => ($on ? theme.font.weight.semibold : theme.font.weight.regular)};
  background: ${({ $on, theme }) => ($on ? theme.color.surface.selected : 'transparent')};
  color: ${({ $on, theme }) => ($on ? theme.color.text.heading : theme.color.text.muted)};
  transition: background ${({ theme }) => theme.motion.fast};
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:has(input:focus-visible) {
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Dot = styled.span`
  display: inline-block;
  width: 5px;
  height: 5px;
  margin-left: 6px;
  vertical-align: 2px;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.foxlight};
`;

/**
 * Mutually exclusive options: mode, Simple or Graph, Changes or Refined or
 * Mine. Native radios underneath, so the arrow keys move the choice and one
 * Tab stop covers the group, as a radio group promises.
 */
export const SegmentedControl = <Value extends string>({
  options,
  value,
  onChange,
  onReselect,
  departed = false,
  size = 'md',
  shape = 'rounded',
  'aria-label': ariaLabel,
  'data-testid': testId,
}: SegmentedControlProps<Value>) => {
  const name = useId();
  const pill = shape === 'pill';
  return (
    <Group $sm={size === 'sm'} $pill={pill} data-testid={testId}>
      <Legend>{ariaLabel}</Legend>
      {options.map((option) => (
        <Segment key={option.value} $sm={size === 'sm'} $pill={pill} $on={option.value === value}>
          <Radio
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => {
              onChange(option.value);
            }}
            onClick={() => {
              if (option.value === value) {
                onReselect?.(option.value);
              }
            }}
          />
          {option.label}
          {departed && option.value === value && <Dot aria-hidden />}
        </Segment>
      ))}
    </Group>
  );
};
