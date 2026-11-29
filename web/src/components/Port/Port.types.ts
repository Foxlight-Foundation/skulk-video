/** What flows through a port: media is starlight, prompt is foxlight, control is quiet. */
export type PortType = 'media' | 'prompt' | 'control';

export interface PortProps {
  type?: PortType;
  /** Which edge of the node the port sits on. */
  side?: 'left' | 'right';
  /** Offset from the node's top, in pixels. */
  top: number;
  /** Mono label beside the port: `PROMPT`. */
  label?: string | undefined;
  /** Accessible name; the label or the type otherwise. */
  'aria-label'?: string;
  onClick?: (() => void) | undefined;
  'data-testid'?: string;
}
