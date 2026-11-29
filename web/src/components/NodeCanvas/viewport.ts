import { ZOOM_MAX, ZOOM_MIN, type Viewport } from './NodeCanvas.types';

/** Zoom per wheel notch, compounded. */
export const ZOOM_STEP = 1.1;

export const clampZoom = (zoom: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

/** The view after zooming by a factor about a point in canvas-frame pixels: that point stays put. */
export const zoomAbout = (view: Viewport, factor: number, point: [number, number]): Viewport => {
  const zoom = clampZoom(view.zoom * factor);
  const ratio = zoom / view.zoom;
  return { zoom, x: point[0] - (point[0] - view.x) * ratio, y: point[1] - (point[1] - view.y) * ratio };
};
