import { describe, expect, it } from 'vitest';
import { extent, outsideFrame, portCentre, snap, tidyLayout } from './layout';
import { shotGraph, type ShotGraphInput } from './model';

const media = { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`) };

const input: ShotGraphInput = {
  shot: { workflow: {}, prompt: 'fox', mode: 'auto', seconds: null, aspect: null, size: null, canvas: null, steps: null, seed: null, seedLocked: false, model: null, audio: true, takes: 1, references: [], quality: null, lora: null, loraStrength: null, sampler: null, scheduler: null, videoShift: null, audioShift: null, referenceFidelity: null, followKind: null },
  plan: null,
  report: null,
  refiner: null,
  rows: [],
  host: null,
  media,
  pruned: new Set(),
};

describe('tidy layout', () => {
  it('places the five-node shot where the design drew it', () => {
    const { nodes } = shotGraph(input);
    expect(tidyLayout(nodes)).toEqual({
      sources: { x: 80, y: 90 },
      intent: { x: 80, y: 300 },
      guide: { x: 380, y: 320 },
      model: { x: 700, y: 120 },
      output: { x: 1060, y: 130 },
    });
    // A sweep's takes stack in a fifth column.
    const withTakes = shotGraph({ ...input, rows: [1, 2].map((seed) => ({ operation_id: `t${String(seed)}`, state: 'succeeded' as const, submission: 'accepted' as const, submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', input: { prompt: 'x', batch: 'b', seed } })) });
    const placed = tidyLayout(withTakes.nodes);
    expect([placed['take-t1'], placed['take-t2']]).toEqual([
      { x: 1300, y: 90 },
      { x: 1300, y: 270 },
    ]);
  });

  it('finds every wire end at a port centre on the node edge', () => {
    const { nodes } = shotGraph(input);
    const positions = tidyLayout(nodes);
    const sources = nodes[0];
    const model = nodes[3];
    if (sources === undefined || model === undefined) {
      throw new Error('nodes');
    }
    expect(portCentre(positions.sources ?? { x: 0, y: 0 }, sources.width, sources.ports[0] ?? { id: 'out', type: 'media', side: 'right', top: 54, name: 'out' })).toEqual([300, 150]);
    const refs = model.ports.find((port) => port.id === 'refs');
    expect(refs !== undefined && portCentre(positions.model ?? { x: 0, y: 0 }, model.width, refs)).toEqual([700, 190]);
    // A folded node keeps its ports level with its header, so its wires stay attached.
    expect(refs !== undefined && portCentre(positions.model ?? { x: 0, y: 0 }, model.width, refs, true)).toEqual([700, 140]);
  });

  it('snaps to half the dot grid and measures the extent', () => {
    expect([snap(0), snap(5), snap(6), snap(117), snap(-4)]).toEqual([0, 0, 11, 121, 0]);
    const { nodes } = shotGraph(input);
    // The tidy layout starts at (80, 90); the box keeps 80 by 60 around the nodes.
    expect(extent(nodes, tidyLayout(nodes))).toEqual({ left: 0, top: 30, width: 1320, height: 490 });
    // A measured node taller than its budget grows the box.
    expect(extent(nodes, tidyLayout(nodes), { model: 400 }).height).toBe((tidyLayout(nodes).model?.y ?? 0) + 400 + 60 - 30);
    // Nodes moved away from the origin are boxed where they are.
    const moved = Object.fromEntries(Object.entries(tidyLayout(nodes)).map(([id, position]) => [id, { x: position.x + 1000, y: position.y + 500 }]));
    expect(extent(nodes, moved)).toMatchObject({ left: 1000, top: 530, width: 1320, height: 490 });
    expect(extent([], {})).toEqual({ left: 0, top: 0, width: 0, height: 0 });
  });
});

describe('outside the frame', () => {
  const frame = { width: 1000, height: 600 };
  const view = { x: 0, y: 0, zoom: 1 };

  it('holds a box that fits under the view', () => {
    expect(outsideFrame({ left: 10, top: 10, width: 900, height: 500 }, view, frame)).toBe(false);
  });

  it('reports a box that runs past any edge', () => {
    expect(outsideFrame({ left: 10, top: 10, width: 1200, height: 500 }, view, frame)).toBe(true);
    expect(outsideFrame({ left: 10, top: 10, width: 900, height: 700 }, view, frame)).toBe(true);
    expect(outsideFrame({ left: -20, top: 10, width: 100, height: 100 }, view, frame)).toBe(true);
    expect(outsideFrame({ left: 10, top: 10, width: 100, height: 100 }, { x: 0, y: -50, zoom: 1 }, frame)).toBe(true);
  });

  it('applies the zoom, and never reports an empty graph', () => {
    expect(outsideFrame({ left: 0, top: 0, width: 1800, height: 1000 }, { x: 0, y: 0, zoom: 0.5 }, frame)).toBe(false);
    expect(outsideFrame({ left: 0, top: 0, width: 0, height: 0 }, view, frame)).toBe(false);
  });
});
