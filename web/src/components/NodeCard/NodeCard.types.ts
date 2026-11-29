import type { ReactNode } from 'react';

export type NodeState = 'default' | 'selected' | 'running' | 'error';

export interface NodeCardProps {
  /** Mono header kind: `SOURCES`, `INTENT`, `GUIDE · REFINE`, `MODEL`, `OUTPUT`, `TAKE`, `NOTE`. */
  kind: string;
  /** Appended to the kind: `TAKE · 01`. */
  title?: string | undefined;
  /** Mono note at the header's right when not running. */
  meta?: ReactNode;
  state?: NodeState;
  /** Selected, independently of what the node is doing; a running node can be selected too. */
  selected?: boolean | undefined;
  /** Width in pixels; the node width (220) by default; Model is 280, Guide 260, Output 180. */
  width?: number;
  /** Position on the canvas, in pixels. */
  x?: number;
  y?: number;
  /** Header only. */
  collapsed?: boolean;
  /** Mono footer line; amber while running: `rewriting · 3 s`. */
  footer?: ReactNode;
  /** Body rows. */
  children?: ReactNode;
  /** `Port`s positioned on the edges; unlike the body, they stay when the node is folded. */
  ports?: ReactNode;
  onSelect?: (() => void) | undefined;
  /**
   * Makes the node movable: dragging its header, or the arrow keys on its
   * header button, report the new position (snapped to the grid); the caller
   * places the node.
   */
  onMove?: ((position: { x: number; y: number }) => void) | undefined;
  /** Fold or unfold on a double-click of the header. */
  onToggleCollapse?: (() => void) | undefined;
  /** The canvas zoom the node is drawn at, so a drag moves it by canvas pixels; 1 by default. */
  scale?: number | undefined;
  'data-testid'?: string;
}
