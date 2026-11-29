import styled from 'styled-components';
import type { ToggleProps } from './Toggle.types';

const Root = styled.label`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  cursor: pointer;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.body};
  color: ${({ theme }) => theme.color.text.body};
  &:has(input:disabled) {
    cursor: default;
    color: ${({ theme }) => theme.color.text5};
  }
`;

const Input = styled.input`
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
  margin: 0;
`;

const Track = styled.span<{ $on: boolean }>`
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ $on, theme }) => ($on ? theme.color.foxlight : theme.color.line.control)};
  transition: background ${({ theme }) => theme.motion.base};
  ${Input}:focus-visible + & {
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Knob = styled.span<{ $on: boolean }>`
  position: absolute;
  top: 3px;
  left: ${({ $on }) => ($on ? '17px' : '3px')};
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: ${({ $on, theme }) => ($on ? theme.color.onFoxlight : theme.color.text.heading)};
  transition: left ${({ theme }) => theme.motion.base} ${({ theme }) => theme.motion.ease};
`;

/** Binary switch; on is amber. A real checkbox underneath. */
export const Toggle = ({ on, onChange, label, disabled = false, 'data-testid': testId }: ToggleProps) => (
  <Root data-testid={testId}>
    <Input
      type="checkbox"
      role="switch"
      checked={on}
      disabled={disabled}
      aria-checked={on}
      onChange={() => {
        onChange(!on);
      }}
    />
    <Track $on={on} aria-hidden data-track>
      <Knob $on={on} />
    </Track>
    {label}
  </Root>
);
