import type { NodeState } from '../components/NodeCard';
import type { PortType } from '../components/Port';

/** The node kinds a shot draws; a take is a sweep branch. */
export type GraphNodeKind = 'sources' | 'intent' | 'guide' | 'model' | 'output' | 'take';

/** A typed connection point on a node's edge, in the node's own coordinates. */
export interface GraphPort {
  /** Unique within the node: `out`, `refs`, `prompt`. */
  id: string;
  type: PortType;
  side: 'left' | 'right';
  /** Offset from the node's top, in pixels. */
  top: number;
  /** Mono label beside the port: `REFS`. */
  label?: string | undefined;
  /** Accessible name: `Sources out`. */
  name: string;
}

/** One row of the sources node. */
export interface SourceRow {
  sha256: string;
  label: string;
  /** Mono kind tag: `IMG`, `AUD`, `CLIP`. */
  tag: 'IMG' | 'AUD' | 'CLIP' | 'PATH';
  /** What the source is to the shot, in the page's words: `start`, `source clip`. */
  role: string;
  /** An image's thumbnail URL. */
  thumbnail?: string | undefined;
}

/** A mono label and value pair on the model node. */
export interface GraphFact {
  label: string;
  value: string;
}

/** One stage of the engine chain the plan implies, as the model node lists it when expanded. */
export interface ChainStage {
  id: string;
  name: string;
  value: string;
}

/** The take the output node shows: in flight, or the newest settled one. */
export interface OutputTake {
  operationId: string;
  /** Still in flight: queued, running, or interrupted and outstanding. */
  live: boolean;
  /** The engine is on it now; only this state animates. */
  running: boolean;
  /** Fraction complete while running. */
  progress: number | null;
  stage: string | null;
  /** Settled without a clip: failed, cancelled, or never confirmed started. */
  failed: boolean;
  /** Settled without a clip but not a failure: cancelled, or may not have started. */
  quiet: boolean;
  /** The row's state word: `failed`, `cancelled`, `succeeded`. */
  state: string;
  /** What the take says without a clip: the failure's reason, `cancelled`, `may not have started`. */
  error: string | null;
  /** The finished clip's still. */
  thumbnail: string | undefined;
}

interface GraphNodeBase {
  id: string;
  kind: GraphNodeKind;
  /** Mono header kind: `SOURCES`, `GUIDE · REFINE`. */
  heading: string;
  /** Appended to the heading: a take's number. */
  title?: string | undefined;
  /** Mono note at the header's right. */
  meta?: string | undefined;
  state: NodeState;
  width: number;
  /** Column on the canvas, left to right. */
  rank: number;
  footer?: string | undefined;
  ports: GraphPort[];
}

export interface SourcesNode extends GraphNodeBase {
  kind: 'sources';
  references: SourceRow[];
}

export interface IntentNode extends GraphNodeBase {
  kind: 'intent';
  prompt: string;
  words: number;
  /** The prompt is already in the model's own field structure. */
  structured: boolean;
}

export interface GuideNode extends GraphNodeBase {
  kind: 'guide';
  refining: boolean;
  failed: boolean;
  /** The chat model that rewrote, or will. */
  model: string;
  guide: string;
}

export interface ModelNode extends GraphNodeBase {
  kind: 'model';
  name: string;
  mode: string;
  host: string | null;
  facts: GraphFact[];
  /** The ComfyUI chain the plan implies, loaders to save; a readout until the engine tier is real. */
  chain: ChainStage[];
}

export interface OutputNode extends GraphNodeBase {
  kind: 'output';
  take: OutputTake | null;
  /** Takes still queued or running in the sweep. */
  active: number;
}

/** One take of a sweep, hung off the output. */
export interface TakeNode extends GraphNodeBase {
  kind: 'take';
  operationId: string;
  /** One-based position in the sweep. */
  index: number;
  seed: number | null;
  /** The take's state word: `queued`, `running`, `succeeded`, `failed`. */
  status: string;
  live: boolean;
  running: boolean;
  failed: boolean;
  thumbnail: string | undefined;
  /** The finished clip's length: `4.46 s`. */
  length: string | null;
}

export type GraphNode = SourcesNode | IntentNode | GuideNode | ModelNode | OutputNode | TakeNode;

/** A wire from one node's port to another's. */
export interface GraphWire {
  id: string;
  from: { node: string; port: string };
  to: { node: string; port: string };
  type: PortType;
  /** Something is moving along it: a guide rewriting, a render in flight. */
  flowing: boolean;
  state: 'default' | 'active' | 'invalid';
}

/** The shot as a chain: what the graph screen draws. */
export interface ShotGraph {
  nodes: GraphNode[];
  wires: GraphWire[];
}

/** A position on the canvas, in pixels. */
export interface Position {
  x: number;
  y: number;
}
