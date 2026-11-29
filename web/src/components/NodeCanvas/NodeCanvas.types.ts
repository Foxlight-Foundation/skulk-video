import type { ReactNode } from 'react';

/** Where the canvas is looked at: the pan in pixels and the zoom factor. */
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

/** The zoom the canvas allows. */
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 2.5;

export interface NodeCanvasProps {
  /** CSS width; the full container by default. */
  width?: string;
  /** CSS height. */
  height?: string;
  /** `Wire`s, rendered inside the canvas's svg. */
  wires?: ReactNode;
  /** `NodeCard`s. */
  children?: ReactNode;
  /** The bottom-left tool strip. */
  toolbar?: boolean;
  /** The bottom-right wire legend. */
  legend?: boolean;
  /** A count read-out before the legend: `5 nodes · 4 wires`. */
  summary?: string | undefined;
  onAddNode?: (() => void) | undefined;
  onFit?: (() => void) | undefined;
  onTidy?: (() => void) | undefined;
  /** Step the shot back or forward; a tool shows when its handler is given and is disabled when it cannot. */
  onUndo?: (() => void) | undefined;
  onRedo?: (() => void) | undefined;
  canUndo?: boolean | undefined;
  canRedo?: boolean | undefined;
  /** The zoom read-out in the tool strip, percent: 100. */
  zoom?: number | undefined;
  /** Resets the zoom; without it the read-out is inert. */
  onZoom?: (() => void) | undefined;
  /** The view of the canvas, when the caller owns one; the layer is translated and scaled by it. */
  viewport?: Viewport | undefined;
  /**
   * Makes the canvas navigable: the wheel pans, the wheel with control or
   * command (a pinch) zooms about the cursor, and a drag on empty canvas pans.
   */
  onViewport?: ((viewport: Viewport) => void) | undefined;
  /** A click on empty canvas, for clearing a selection. */
  onBackgroundClick?: (() => void) | undefined;
  'data-testid'?: string;
}
