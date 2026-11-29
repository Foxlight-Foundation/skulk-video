import styled from 'styled-components';
import type { PortProps, PortType } from './Port.types';

const Disc = styled.button<{ $type: PortType; $side: 'left' | 'right'; $top: number }>`
  position: absolute;
  ${({ $side }) => $side}: -6px;
  top: ${({ $top }) => $top}px;
  width: ${({ theme }) => theme.layout.port};
  height: ${({ theme }) => theme.layout.port};
  border-radius: 50%;
  background: ${({ $type, theme }) => theme.color.port[$type]};
  border: 2px solid ${({ theme }) => theme.color.void};
  box-sizing: border-box;
  padding: 0;
  cursor: crosshair;
  &:disabled {
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Label = styled.span<{ $side: 'left' | 'right'; $top: number }>`
  position: absolute;
  ${({ $side }) => $side}: -8px;
  top: ${({ $top }) => $top - 4}px;
  transform: ${({ $side }) => ($side === 'left' ? 'translateX(-100%)' : 'translateX(100%)')};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: 9px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
  padding-inline: 6px;
  white-space: nowrap;
  pointer-events: none;
`;

/** Typed connection point on a node's edge; the colour is the type. */
export const Port = ({ type = 'media', side = 'left', top, label, 'aria-label': ariaLabel, onClick, 'data-testid': testId }: PortProps) => (
  <>
    <Disc
      type="button"
      aria-label={ariaLabel ?? label ?? `${type} port`}
      $type={type}
      $side={side}
      $top={top}
      onClick={onClick}
      disabled={onClick === undefined}
      data-testid={testId}
      data-port={type}
    />
    {label !== undefined && (
      <Label aria-hidden $side={side} $top={top}>
        {label}
      </Label>
    )}
  </>
);
