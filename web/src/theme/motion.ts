import { keyframes } from 'styled-components';

/** The three animations the design system allows; nothing bounces. */
export const liveDot = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: .28; }
`;

export const sweep = keyframes`
  0% { transform: translateX(-100%); }
  100% { transform: translateX(320%); }
`;

export const flow = keyframes`
  to { stroke-dashoffset: -24; }
`;

/** Live dots pulse at 1.6 s, progress sweeps at 1.9 s, prompt wires flow at 1.2 s. */
export const motionTiming = {
  liveDot: '1.6s',
  sweep: '1.9s',
  flow: '1.2s',
} as const;
