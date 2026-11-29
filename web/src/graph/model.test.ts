import { describe, expect, it } from 'vitest';
import type { RenderRequest, RenderResult, Status } from '../api';
import { engineChain, MAX_BRANCHES, outputTake, shotGraph, type ShotDocument, type ShotGraphInput } from './model';

const media = {
  asset: (sha: string) => new URL(`http://127.0.0.1:1/s/t/media/assets/${sha}`),
  render: (path: string) => new URL(`http://127.0.0.1:1/s/t/media/renders/${path.split('/').pop() ?? ''}`),
};

const shot: ShotDocument = {
  workflow: {},
  prompt: 'A red fox trots across a snowy meadow at dawn.',
  mode: 'auto',
  seconds: 4,
  aspect: '16:9',
  size: null,
  canvas: null,
  steps: 4,
  seed: 7,
  seedLocked: false,
  model: null,
  audio: true,
  takes: 1,
  quality: null,
  lora: null,
  loraStrength: null,
  sampler: null,
  scheduler: null,
  videoShift: null,
  audioShift: null,
  referenceFidelity: null,
  followKind: null,
  references: [
    { role: 'first_frame', sha256: 'a'.repeat(64), label: 'keyframe_dawn.png', kind: 'image' },
    { role: 'reference', sha256: 'c'.repeat(64), label: 'wind_meadow.wav', kind: 'audio' },
  ],
};

const input = (over: Partial<ShotGraphInput> = {}): ShotGraphInput => ({ shot, plan: null, report: null, refiner: null, rows: [], host: 'kite6', media, pruned: new Set(), ...over });

const take = (over: Partial<Status<RenderRequest, RenderResult>>): Status<RenderRequest, RenderResult> => ({
  operation_id: 'take',
  state: 'succeeded',
  submission: 'accepted',
  submitted_at: 1,
  updated_at: 2,
  stale: false,
  input_digest: 'd',
  input: { prompt: 'x' },
  result: { job_id: 'j', video_path: 'renders/take.mp4', thumbnail_path: 'renders/take.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46 },
  ...over,
});

describe('shotGraph', () => {
  it('routes LTX intent directly and shows its own workflow and component chain', () => {
    const graph = shotGraph(input({ shot: { ...shot, model: 'ltx' }, report: { ready: true, api_reachable: true, engines: [{ model: 'ltx', family: 'ltx-2.5', display_name: 'LTX-2.5', default_steps: 8, trained_short_edge: 512, draft_short_edge: 448, canvas_multiple: 64, default_seconds: 1, fps: 24 }] }, plan: { plan_digest: 'a'.repeat(64), model: 'ltx', family: 'ltx-2.5', display_name: 'LTX-2.5', mode: 't2va', width: 512, height: 512, frames: 49, seconds: 2, fps: 24, steps: 8, sampling_stage_steps: [8, 3], adapter: null, audio: true, seed: 1, pipeline: 'distilled_two_stage', decoder: 'convolutional' } }));
    expect(graph.nodes.some((node) => node.kind === 'guide')).toBe(false);
    expect(graph.wires.some((wire) => wire.from.node === 'intent' && wire.to.node === 'model')).toBe(true);
    const model = graph.nodes.find((node) => node.kind === 'model');
    expect(model?.kind === 'model' && model.chain.map((stage) => stage.value).join(' ')).toContain('8 + 3 steps');
    expect(JSON.stringify(graph)).not.toMatch(/MiniMax|CLIP minimax|res_multistep/);
    // A person reads workflow, decoder and mode in plain words, never as identifiers.
    const read = model?.kind === 'model' ? [...model.chain.map((stage) => stage.value), ...model.facts.map((fact) => fact.value)].join(' | ') : '';
    expect(read).toContain('Distilled · two stages');
    expect(read).toContain('standard decoder');
    expect(read).toContain('text → video + audio');
    expect(read).not.toMatch(/distilled_two_stage|convolutional|\bt2va\b/);
  });
  it('draws the shot as five nodes in four columns and four typed wires', () => {
    const graph = shotGraph(input());
    expect(graph.nodes.map((node) => [node.id, node.rank])).toEqual([
      ['sources', 0],
      ['intent', 0],
      ['guide', 1],
      ['model', 2],
      ['output', 3],
    ]);
    expect(graph.wires.map((wire) => [wire.from.node, wire.to.port, wire.type])).toEqual([
      ['sources', 'refs', 'media'],
      ['intent', 'in', 'prompt'],
      ['guide', 'prompt', 'prompt'],
      ['model', 'in', 'media'],
    ]);
    const sources = graph.nodes[0];
    expect(sources?.kind === 'sources' && sources.references.map((row) => [row.label, row.tag, row.thumbnail !== undefined])).toEqual([
      ['keyframe_dawn.png', 'IMG', true],
      ['wind_meadow.wav', 'AUD', false],
    ]);
    expect(sources?.meta).toBe('2');
    const intent = graph.nodes[1];
    expect(intent?.kind === 'intent' && intent.words).toBe(10);
    expect(intent?.footer).toBe('10 words · plain intent');
    const model = graph.nodes[3];
    expect(model?.meta).toBe('resident · kite6');
    expect(model?.kind === 'model' && model.facts.map((fact) => fact.label)).toEqual(['MODE', 'LENGTH', 'FRAME', 'STEPS', 'SEED', 'AUDIO', 'TAKES']);
    expect(model?.footer).toBeUndefined();
    expect(model?.kind === 'model' && model.facts[4]?.value).toBe('7');
    expect(graph.nodes[4]?.footer).toBe('mp4 · 24 fps · 2ch');
    expect(graph.wires[3]?.state).toBe('default');
  });

  it('flows the guide wire while a refinement runs and marks a failed one', () => {
    const running = shotGraph(input({ refiner: { operation_id: 'r', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' } }));
    const guide = running.nodes[2];
    expect(guide?.state).toBe('running');
    expect(guide?.footer).toBe('rewriting');
    expect(running.wires[2]?.flowing).toBe(true);
    const failed = shotGraph(input({ refiner: { operation_id: 'r', state: 'failed', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', error: 'the chat model stopped' } }));
    expect(failed.nodes[2]?.state).toBe('error');
    expect(failed.nodes[2]?.footer).toBe('failed · the chat model stopped');
    expect(failed.wires[2]?.flowing).toBe(false);
  });

  it('shows the take in flight ahead of an older success, then the newest settled one', () => {
    const inFlight = shotGraph(input({ rows: [take({ operation_id: 'now', state: 'running', progress: 0.4, stage: 'sampling', result: undefined }), take({})] }));
    const output = inFlight.nodes[4];
    expect(output?.kind === 'output' && output.take).toMatchObject({ operationId: 'now', live: true, running: true, progress: 0.4, stage: 'sampling', failed: false, thumbnail: undefined });
    expect(output?.state).toBe('running');
    expect(output?.footer).toBe('sampling');
    expect(inFlight.wires[3]).toMatchObject({ flowing: true, state: 'active' });
    // A take still queued is live but not running: nothing animates, and the
    // node says queued rather than rendering.
    const queued = shotGraph(input({ rows: [take({ operation_id: 'later', state: 'queued', result: undefined }), take({})] }));
    const waiting = queued.nodes[4];
    expect(waiting?.kind === 'output' && waiting.take).toMatchObject({ operationId: 'later', live: true, running: false, stage: null });
    expect(waiting?.state).toBe('default');
    expect(waiting?.footer).toBe('queued');
    expect(queued.wires[3]).toMatchObject({ flowing: false, state: 'active' });
    const done = shotGraph(input({ rows: [take({})] }));
    const settled = done.nodes[4];
    expect(settled?.kind === 'output' && settled.take?.thumbnail).toContain('media/renders/take.jpg');
    expect(settled?.footer).toBe('→ Renders');
    const failed = shotGraph(input({ rows: [take({ operation_id: 'bad', state: 'failed', submitted_at: 3, error: 'the host ran out of memory', result: undefined }), take({})] }));
    const bad = failed.nodes[4];
    expect(bad?.state).toBe('error');
    expect(bad?.kind === 'output' && bad.take).toMatchObject({ operationId: 'bad', failed: true, state: 'failed', error: 'the host ran out of memory', thumbnail: undefined });
  });

  it('names the plan over the draft once there is one, and the model the shot pinned', () => {
    const graph = shotGraph(
      input({
        shot: { ...shot, model: 'minimax/h3-bf16', mode: 'auto', seconds: null },
        plan: { plan_digest: 'p'.repeat(64), model: 'minimax/h3-bf16', display_name: 'MiniMax H3', mode: 'fl2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6', estimated_seconds: 272 },
        host: null,
      }),
    );
    const model = graph.nodes[3];
    expect(model?.kind === 'model' && [model.name, model.mode, model.host]).toEqual(['MiniMax H3 bf16', 'fl2va', null]);
    expect(model?.meta).toBe('not placed');
    expect(model?.footer).toBe('~5 min');
  });

  it('says a placed plan has no estimate yet, until its host has rendered the card', () => {
    const plan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 'fl2va' as const, seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true };
    const footer = (over: Record<string, unknown>) => shotGraph(input({ shot, plan: { ...plan, ...over }, host: null })).nodes[3]?.footer;
    expect(footer({ render_host: 'kite6', estimated_seconds: null })).toBe('no estimate yet');
    expect(footer({ render_host: null, estimated_seconds: null })).toBeUndefined();
    expect(footer({ render_host: 'kite6', estimated_seconds: 41 })).toBe('~1 min');
  });
});

describe('the steps fact', () => {
  it('counts the engine settings the shot changed beside the steps', () => {
    const report = {
      ready: true,
      api_reachable: true,
      default_model: 'minimax/h3-int8',
      qualities: [{ model: 'minimax/h3-int8', name: 'draft' as const, title: 'Draft', adapter: 'turbo_4step', steps: 4, note: '' }],
      engines: [
        {
          model: 'minimax/h3-int8',
          default_steps: 20,
          canvas_multiple: 32,
          trained_short_edge: 768,
          draft_short_edge: 480,
          adapters: [{ name: 'turbo_4step', steps: 4, strength: 1 }],
          default_seconds: 4,
          fps: 24,
          samplers: ['res_multistep', 'euler'],
          default_sampler: 'res_multistep',
          schedulers: ['simple', 'beta'],
          default_scheduler: 'simple',
        },
      ],
    };
    // On the Draft preset with its own adapter: nothing departs until the shot changes a setting.
    const onPreset: Partial<ShotDocument> = { quality: 'draft', lora: 'turbo_4step' };
    const facts = (over: Partial<ShotDocument>) => {
      const graph = shotGraph(input({ shot: { ...shot, ...onPreset, ...over }, report }));
      const model = graph.nodes.find((node) => node.kind === 'model');
      return model?.kind === 'model' ? model.facts.find((fact) => fact.label === 'STEPS')?.value : undefined;
    };
    expect(facts({})).toBe('4 · fastest');
    expect(facts({ sampler: 'euler', scheduler: 'beta' })).toBe('4 · fastest · 2 changes');
  });
});

describe('engineChain', () => {
  it('lists the chain the plan implies, loaders to save, with the resolved values', () => {
    const plan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 'fl2va' as const, seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: 'turbo_fl2v_4step_768p', adapter_strength: null, seed: 7, audio: true };
    expect(engineChain(shot, plan).map((stage) => [stage.name, stage.value])).toEqual([
      ['load', 'UNET int8 · CLIP minimax · VAE video · VAE audio'],
      ['adapter', 'turbo_fl2v_4step_768p · strength card'],
      ['sigma shift', 'video and audio from the adapter'],
      ['condition', 'fl2va · 1344×768 · 107 fr · start frame · 1 ref'],
      ['sample', 'res_multistep · simple · 4 steps · seed 7'],
      ['decode', 'video VAE · audio VAE'],
      ['save', 'mp4 · h264 · 24 fps · aac'],
    ]);
    expect(engineChain(shot, { ...plan, adapter: null, audio: false, seed: null }).map((stage) => stage.value)).toEqual([
      'UNET int8 · CLIP minimax · VAE video',
      'none · full schedule',
      'video and audio from the card',
      'fl2va · 1344×768 · 107 fr · start frame · 1 ref',
      'res_multistep · simple · 4 steps · seed auto',
      'video VAE',
      'mp4 · h264 · 24 fps',
    ]);
    // A plan that resolved the engine settings reads them, each shift with its source.
    const resolved = engineChain(shot, {
      ...plan,
      sampler: 'heun',
      scheduler: 'karras',
      video_shift: 9,
      video_shift_from: 'request',
      audio_shift: null,
      audio_shift_from: 'model',
    });
    expect(resolved.find((stage) => stage.id === 'shift')?.value).toBe('video 9 from the shot · audio model default');
    expect(resolved.find((stage) => stage.id === 'sample')?.value).toBe('heun · karras · 4 steps · seed 7');
    expect(engineChain(shot, null)).toEqual([{ id: 'plan', name: 'chain', value: 'plan the shot to see it' }]);
    // Frames condition the image-to-video path; only keyframes are guide stages.
    const both = { ...shot, references: [...shot.references, { role: 'last_frame' as const, sha256: 'd'.repeat(64), label: 'dusk.png', kind: 'image' as const }, { role: 'keyframe' as const, sha256: 'e'.repeat(64), label: 'mid.png', kind: 'image' as const }] };
    expect(engineChain(both, plan)[3]?.value).toBe('fl2va · 1344×768 · 107 fr · start and end frames · 1 guide · 1 ref');
    // The loader names the precision the planned card carries, not a fixed one.
    expect(engineChain(shot, { ...plan, model: 'minimax/h3-bf16' })[0]?.value).toBe('UNET bf16 · CLIP minimax · VAE video · VAE audio');
    expect(engineChain(shot, { ...plan, model: 'Comfy-Org/MiniMax-H3-FL2VA-comfy-int8' })[0]?.value).toBe('UNET int8 · CLIP minimax · VAE video · VAE audio');
    expect(engineChain(shot, { ...plan, model: 'some/other-card' })[0]?.value).toBe('UNET card · CLIP minimax · VAE video · VAE audio');
  });
});

describe('what the shot follows', () => {
  const guided = {
    ready: true,
    api_reachable: true,
    default_model: 'minimax/h3-int8',
    engines: [{ model: 'minimax/h3-int8', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, guides: [{ kind: 'pose', modes: ['t2va', 'fl2va', 'ref2va'] }], default_guide: 'pose' }],
  } as ShotGraphInput['report'];
  const facts = (graph: ReturnType<typeof shotGraph>) => {
    const model = graph.nodes.find((node) => node.kind === 'model');
    return model?.kind === 'model' ? model.facts : [];
  };

  it('reads FOLLOWS on the model node only where the card derives a guide', () => {
    expect(facts(shotGraph(input())).some((fact) => fact.label === 'FOLLOWS')).toBe(false);
    const offered = facts(shotGraph(input({ report: guided })));
    expect(offered.map((fact) => fact.label)).toEqual(['MODE', 'LENGTH', 'FRAME', 'STEPS', 'FOLLOWS', 'SEED', 'AUDIO', 'TAKES']);
    expect(offered.find((fact) => fact.label === 'FOLLOWS')?.value).toBe('off');
    const clip = { role: 'control' as const, sha256: 'f'.repeat(64), label: 'dancer.mp4', kind: 'video' as const };
    const following = facts(shotGraph(input({ report: guided, shot: { ...shot, references: [...shot.references, clip] } })));
    expect(following.find((fact) => fact.label === 'FOLLOWS')?.value).toBe('pose · dancer.mp4');
  });

  it('puts the derived guide in the chain before the conditioning', () => {
    const plan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 't2va' as const, seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 20, adapter: null, adapter_strength: null, seed: 7, audio: true };
    expect(engineChain(shot, plan).some((stage) => stage.id === 'follow')).toBe(false);
    const chain = engineChain(shot, { ...plan, control_kind: 'depth', control_strength: null, control_start: 0, control_end: 1 });
    const at = chain.findIndex((stage) => stage.id === 'follow');
    expect(chain[at]).toEqual({ id: 'follow', name: 'follows', value: 'depth from the clip · card strength · 0 → 1' });
    expect(chain[at + 1]?.id).toBe('condition');
  });
});

describe('the region a shot regenerates', () => {
  it('reads REGION on the model node only while a mask is attached', () => {
    const facts = (graph: ReturnType<typeof shotGraph>) => {
      const model = graph.nodes.find((node) => node.kind === 'model');
      return model?.kind === 'model' ? model.facts : [];
    };
    expect(facts(shotGraph(input())).some((fact) => fact.label === 'REGION')).toBe(false);
    const painted = {
      ...shot,
      references: [
        { role: 'source' as const, sha256: 'c'.repeat(64), label: 'take · seed 7', kind: 'video' as const },
        { role: 'mask' as const, sha256: 'b'.repeat(64), label: 'region · take · seed 7', kind: 'image' as const },
      ],
    };
    expect(facts(shotGraph(input({ shot: painted }))).find((fact) => fact.label === 'REGION')?.value).toBe('painted · take · seed 7');
  });
});

describe('sweep branches', () => {
  const member = (id: string, seed: number, state: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled', at: number) =>
    take({ operation_id: id, state, submitted_at: at, input: { prompt: 'x', batch: 'b1', seed }, ...(state === 'succeeded' ? {} : { result: undefined }) });

  it('hangs the newest sweep off the output, one take per branch, oldest and lowest seed first', () => {
    const graph = shotGraph(input({ rows: [member('c', 9, 'queued', 3), member('b', 8, 'running', 3), member('a', 7, 'succeeded', 3), take({ operation_id: 'old', submitted_at: 1 })] }));
    const takes = graph.nodes.flatMap((node) => (node.kind === 'take' ? [node] : []));
    expect(takes.map((node) => [node.title, node.seed, node.status, node.state, node.rank])).toEqual([
      ['01', 7, 'succeeded', 'default', 4],
      ['02', 8, 'running', 'running', 4],
      ['03', 9, 'queued', 'default', 4],
    ]);
    const output = graph.nodes.find((node) => node.kind === 'output');
    expect(output?.ports.map((port) => port.id)).toEqual(['in', 'out']);
    expect(graph.wires.slice(4).map((wire) => [wire.to.node, wire.flowing, wire.state])).toEqual([
      ['take-a', false, 'active'],
      ['take-b', true, 'default'],
      ['take-c', false, 'default'],
    ]);
    expect(takes[0]?.thumbnail).toContain('media/renders/take.jpg');
    expect(takes[0]?.footer).toBe('seed 7 · succeeded');
    expect(takes[1]?.footer).toBe('seed 8 · rendering');
  });

  it('draws no branches for single takes, and no more than the bound', () => {
    expect(shotGraph(input({ rows: [take({})] })).nodes.some((node) => node.kind === 'take')).toBe(false);
    // A single take newer than the sweep does not hide the sweep.
    const later = shotGraph(input({ rows: [take({ operation_id: 'newer', submitted_at: 9 }), member('a', 7, 'succeeded', 3), member('b', 8, 'succeeded', 3)] }));
    expect(later.nodes.filter((node) => node.kind === 'take')).toHaveLength(2);
    const rows = Array.from({ length: MAX_BRANCHES + 3 }, (_, index) => member(`m${String(index)}`, index, 'succeeded', 5));
    const graph = shotGraph(input({ rows }));
    expect(graph.nodes.filter((node) => node.kind === 'take')).toHaveLength(MAX_BRANCHES);
    const failed = shotGraph(input({ rows: [member('x', 1, 'failed', 5), member('y', 2, 'succeeded', 5)] }));
    expect(failed.wires.find((wire) => wire.to.node === 'take-x')?.state).toBe('invalid');
    expect(failed.nodes.find((node) => node.id === 'take-x')?.state).toBe('error');
    // A cancelled member is quiet, its wire too.
    const cancelled = shotGraph(input({ rows: [member('z', 1, 'cancelled', 5), member('y', 2, 'succeeded', 5)] }));
    expect(cancelled.wires.find((wire) => wire.to.node === 'take-z')?.state).not.toBe('invalid');
    expect(cancelled.nodes.find((node) => node.id === 'take-z')?.state).toBe('default');
  });
});


it('reads the selected Motion workflow before a plan exists', () => {
  const graph = shotGraph(input({ shot: { ...shot, model: 'ltx-motion', workflow: { pipeline: 'motion_tracks', motion_tracks: {} } }, report: { ready: true, api_reachable: true, engines: [{ model: 'ltx-motion', family: 'ltx-2.5', motion_tracks: true, default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 1, fps: 24 }] } }));
  const node = graph.nodes.find((candidate) => candidate.kind === 'model');
  expect(node?.kind === 'model' && node.facts.find((fact) => fact.label === 'WORKFLOW')?.value).toBe('Motion paths');
});

describe('the output take', () => {
  const media = { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/r/${path}`) };
  const take = (state: Status<RenderRequest, RenderResult>['state'], extra: Partial<Status<RenderRequest, RenderResult>> = {}): Status<RenderRequest, RenderResult> => ({ operation_id: 'a', state, submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', ...extra });

  it('draws only a failure as an error, and says a cancellation quietly', () => {
    const none = new Set<string>();
    expect(outputTake([take('failed', { error: 'the render failed on the host' })], media, none)).toMatchObject({ failed: true, quiet: false, error: 'the render failed on the host' });
    expect(outputTake([take('cancelled', { error: 'the job was cancelled' })], media, none)).toMatchObject({ failed: true, quiet: true, error: 'cancelled' });
    expect(outputTake([take('interrupted', { submission: 'uncertain' })], media, none)).toMatchObject({ failed: true, quiet: true, error: 'may not have started' });
  });

  it('says quietly that a take\'s clip was removed, and asks for no still', () => {
    const result = { job_id: 'job-1', video_path: 'renders/job-1.mp4', thumbnail_path: 'renders/job-1.jpg', sha256: 's', size_bytes: 1, width: 512, height: 512, frame_count: 49, fps: 24, seconds: 2 };
    const removed = outputTake([take('succeeded', { result })], media, new Set(['job-1']));
    expect(removed).toMatchObject({ failed: true, quiet: true, error: 'clip removed', thumbnail: undefined });
    expect(outputTake([take('succeeded', { result })], media, new Set())).toMatchObject({ failed: false, thumbnail: 'http://127.0.0.1:1/r/renders/job-1.jpg' });
  });
});

describe('LTX on the graph', () => {
  it('names each source by what it is to the shot, and drops the H3 region on LTX', () => {
    const shot = { ...input({}).shot, workflow: { inpainting: { left: 64, top: 0 } }, references: [{ role: 'source' as const, sha256: 'a'.repeat(64), label: 'street.mp4', kind: 'video' as const }, { role: 'mask' as const, sha256: 'b'.repeat(64), label: 'painted mask.png', kind: 'image' as const }] };
    const report = { ready: true, api_reachable: true, default_model: 'ltx', engines: [{ model: 'ltx', family: 'ltx-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }] };
    const graph = shotGraph(input({ shot, report }));
    const sources = graph.nodes.find((node) => node.kind === 'sources');
    expect(sources?.kind === 'sources' && sources.references.map((reference) => reference.role)).toEqual(['source clip', 'mask']);
    const model = graph.nodes.find((node) => node.kind === 'model');
    const labels = model?.kind === 'model' ? model.facts.map((fact) => fact.label) : [];
    expect(labels).toContain('SOURCE');
    expect(labels).not.toContain('REGION');
  });
});
