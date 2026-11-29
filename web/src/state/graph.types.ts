import type { Viewport } from '../components/NodeCanvas/NodeCanvas.types';
import type { Position } from '../graph/model.types';

/** Where the operator put the nodes, what is selected, what is folded. */
export interface GraphState {
  /** Node positions the operator set; a node absent here sits where tidy puts it. */
  positions: Record<string, Position>;
  selected: string | null;
  /** Nodes folded to their header. */
  collapsed: string[];
  /** Nodes showing more than their facts: the model with its engine chain. */
  expanded: string[];
  toggleExpanded: (id: string) => void;
  /** Where the canvas is looked at; a session thing, not kept. */
  viewport: Viewport;
  setViewport: (viewport: Viewport) => void;
  /** What the graph drew last, for the top bar's badge. */
  counts: { nodes: number; wires: number };
  setCounts: (counts: { nodes: number; wires: number }) => void;
  /** Places a node; the canvas snaps before calling. */
  move: (id: string, position: Position) => void;
  /** Forgets every placement, so the tidy layout applies again. */
  tidy: () => void;
  select: (id: string | null) => void;
  toggleCollapsed: (id: string) => void;
}
