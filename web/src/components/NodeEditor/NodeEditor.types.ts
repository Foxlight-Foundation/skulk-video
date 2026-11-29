import type { ReactNode } from 'react';

export interface NodeEditorProps {
  /** Mono header label: `MODE`, `PROMPT`, `REFERENCE`. */
  title: string;
  /** Position of the panel's anchor in the canvas frame's pixels: its top-left corner, or its bottom-left when placed above. */
  x: number;
  y: number;
  /** Below the node (the default), or above it when the frame has no room beneath. */
  placement?: 'below' | 'above';
  /** The frame's width in pixels; given, the panel is kept inside it sideways. */
  within?: number | undefined;
  /** Panel width in pixels; 320 by default. */
  width?: number;
  /** An action beside the title: a link to the wider surface, say. */
  aside?: ReactNode;
  /** The control being edited. */
  children: ReactNode;
  /** Escape, or a press outside the panel. */
  onClose: () => void;
  'data-testid'?: string;
}
