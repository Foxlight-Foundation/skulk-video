import styled, { css } from 'styled-components';
import { flow, motionTiming } from '../../theme/motion';
import type { PortType } from '../Port';
import { wirePath } from './path';
import type { WireProps } from './Wire.types';

const Path = styled.path<{ $type: PortType; $flowing: boolean; $state: 'default' | 'active' | 'invalid' }>`
  fill: none;
  stroke: ${({ $type, $state, theme }) => ($state === 'invalid' ? theme.color.danger : theme.color.port[$type])};
  stroke-opacity: ${({ $type, $state }) => ($state !== 'default' || $type === 'prompt' ? 1 : 0.55)};
  stroke-width: ${({ $state }) => ($state === 'active' ? 3 : 2)};
  ${({ $flowing }) =>
    $flowing &&
    css`
      stroke-dasharray: 6 6;
      animation: ${flow} ${motionTiming.flow} linear infinite;
    `}
  ${({ $state }) =>
    $state === 'invalid' &&
    css`
      stroke-dasharray: 2 4;
      animation: none;
    `}
`;

/** A wire between two ports, drawn inside the canvas's svg; flowing dashes it. */
export const Wire = ({ from, to, type = 'media', flowing = false, state = 'default', 'data-testid': testId }: WireProps) => (
  <Path d={wirePath(from, to)} $type={type} $flowing={flowing} $state={state} data-testid={testId} data-wire={type} data-state={state} />
);
