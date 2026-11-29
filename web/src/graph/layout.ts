import type { GraphNode, GraphPort, Position } from './model.types';

/** Node positions snap to half the dot grid. */
export const SNAP = 11;

/** Where each column starts, from the design: sources and intent, guide, model, output, takes. */
const COLUMN_X = [80, 380, 700, 1060, 1300] as const;
const COLUMN_Y = [90, 320, 120, 130, 90] as const;

/** Vertical room a node takes when stacked below another, by kind. */
const STACK_HEIGHT = { sources: 180, intent: 150, guide: 140, model: 250, output: 200, take: 150 } as const;
const STACK_GAP = 30;

/** Snap a coordinate to the grid. */
export const snap = (value: number): number => {
  const snapped = Math.round(value / SNAP) * SNAP;
  // A negative fraction rounds to negative zero, which is not a coordinate.
  return snapped === 0 ? 0 : snapped;
};

/**
 * The tidy layout: columns by rank, nodes stacked within a column in the
 * order given. Deterministic, so the same shot always tidies the same way,
 * and the five-node shot lands where the design drew it.
 */
export const tidyLayout = (nodes: readonly GraphNode[]): Record<string, Position> => {
  const next: number[] = [];
  const positions: Record<string, Position> = {};
  for (const node of nodes) {
    const column = Math.min(node.rank, COLUMN_X.length - 1);
    const x = COLUMN_X[column] ?? 80;
    const y = next[column] ?? COLUMN_Y[column] ?? 90;
    positions[node.id] = { x, y };
    next[column] = y + STACK_HEIGHT[node.kind] + STACK_GAP;
  }
  return positions;
};

/** Where every port sits on a folded node: level with its header. */
export const COLLAPSED_PORT_TOP = 14;

/** The centre of a port on a placed node, in canvas pixels; wires start and end here. */
export const portCentre = (position: Position, width: number, port: GraphPort, collapsed = false): [number, number] => [
  port.side === 'left' ? position.x : position.x + width,
  position.y + (collapsed ? COLLAPSED_PORT_TOP : port.top) + 6,
];

/** The room kept around the nodes when the view is fitted to them. */
const EXTENT_PAD = { x: 80, y: 60 } as const;

/**
 * Whether any part of a box, in canvas units, falls outside a frame of the
 * given size under the view's pan and zoom: what decides whether a graph
 * opened for the first time is fitted, so no node starts off-screen.
 */
export const outsideFrame = (
  box: { left: number; top: number; width: number; height: number },
  view: { x: number; y: number; zoom: number },
  frame: { width: number; height: number },
): boolean => box.width > 0 && box.height > 0 && (
  box.left * view.zoom + view.x < 0
  || box.top * view.zoom + view.y < 0
  || (box.left + box.width) * view.zoom + view.x > frame.width
  || (box.top + box.height) * view.zoom + view.y > frame.height
);

/**
 * The box that holds every placed node with room around it, for fitting
 * the view: where it starts as well as how big it is, so nodes moved away
 * from the origin are fitted where they are. A node's rendered height, when
 * measured, replaces the layout's budget for its kind: an unfolded chain or
 * a long reference list is taller than that.
 */
export const extent = (nodes: readonly GraphNode[], positions: Record<string, Position>, heights: Record<string, number> = {}): { left: number; top: number; width: number; height: number } => {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = 0;
  let bottom = 0;
  for (const node of nodes) {
    const position = positions[node.id];
    if (position === undefined) {
      continue;
    }
    left = Math.min(left, position.x);
    top = Math.min(top, position.y);
    right = Math.max(right, position.x + node.width);
    bottom = Math.max(bottom, position.y + (heights[node.id] ?? STACK_HEIGHT[node.kind]));
  }
  if (!Number.isFinite(left)) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  return { left: left - EXTENT_PAD.x, top: top - EXTENT_PAD.y, width: right - left + 2 * EXTENT_PAD.x, height: bottom - top + 2 * EXTENT_PAD.y };
};
