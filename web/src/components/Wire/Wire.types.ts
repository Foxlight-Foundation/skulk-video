import type { PortType } from '../Port';

export interface WireProps {
  /** Centre of the source port, in canvas pixels. */
  from: readonly [number, number];
  /** Centre of the target port, in canvas pixels. */
  to: readonly [number, number];
  type?: PortType;
  /** Dashed and moving: a guide is rewriting along this wire. */
  flowing?: boolean;
  /** `active` is hovered or selected (3px, full); `invalid` a drop whose types mismatch (red, short dashes). */
  state?: 'default' | 'active' | 'invalid';
  'data-testid'?: string;
}
