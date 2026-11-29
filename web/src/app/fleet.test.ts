import { describe, expect, it } from 'vitest';
import type { ReadinessReport } from '../api';
import { cardHost, defaultHost, fleetHosts, fleetState, fleetSummary, isH3, modelWord, selectedHost, soleHost, unreadyWord } from './fleet';

const report: ReadinessReport = {
  ready: true,
  api_reachable: true,
  default_model: 'minimax/h3-int8',
  lanes: [
    { node: 'kite6', backends: ['comfy-cuda'], placed_models: ['qwen/chat', 'minimax/h3-int8'] },
    { node: 'kite5', backends: ['comfy-rocm'], placed_models: [] },
  ],
};

describe('fleet derivations', () => {
  it('does not attribute a selected model to the default card host', () => {
    const fleet: ReadinessReport = { ready: true, api_reachable: true, default_model: 'ltx', default_host: 'Apple GPU', lanes: [{ node: 'Apple GPU', backends: ['mlx_video-metal'], placed_models: ['ltx'] }, { node: 'GPU host', backends: ['comfy-cuda'], placed_models: ['h3'] }] };
    expect(selectedHost(fleet, 'h3', null)).toBe('GPU host');
    expect(selectedHost(fleet, 'other', null)).toBeNull();
    expect(selectedHost(fleet, null, null)).toBe('Apple GPU');
    // A plan for the card that found no ready host is authoritative.
    expect(selectedHost(fleet, 'h3', { plan_digest: 'p'.repeat(64), model: 'h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: null })).toBeNull();
  });
  it('maps the fleet word onto the pill state', () => {
    expect(fleetState('rendering')).toBe('rendering');
    expect(fleetState('ready')).toBe('ready');
    expect(fleetState('not-ready')).toBe('not-ready');
    expect(fleetState('unreachable')).toBe('offline');
    expect(fleetState('checking')).toBe('checking');
  });

  it('lists the hosts, names the one holding the default card, and summarises the fleet', () => {
    expect(fleetHosts(report)).toEqual([
      { name: 'kite6', backend: 'comfy-cuda', resident: 'qwen/chat, MiniMax H3 int8' },
      { name: 'kite5', backend: 'comfy-rocm' },
    ]);
    expect(defaultHost(report)).toBe('kite6');
    expect(defaultHost(null)).toBeNull();
    expect(soleHost(report)).toBeUndefined();
    expect(soleHost({ ...report, lanes: [report.lanes?.[0] ?? { node: 'x', backends: [] }] })).toBe('kite6');
    expect(fleetSummary(report)).toBe('kite6 · qwen/chat, MiniMax H3 int8 resident · kite5 · idle');
    expect(fleetSummary({ ready: false, api_reachable: true, reasons: ['no node advertises a video engine'] })).toBe('no node advertises a video engine');
    expect(fleetHosts(null)).toEqual([]);
  });

  it('names H3 cards by variant and leaves other cards their id', () => {
    expect(isH3('minimax/h3-int8')).toBe(true);
    expect(isH3('other/video-x')).toBe(false);
    expect(modelWord('minimax/h3-int8')).toBe('MiniMax H3 int8');
    expect(modelWord('minimax/h3')).toBe('MiniMax H3');
    expect(modelWord('other/video-x')).toBe('other/video-x');
  });

  it('marks the default card host as rendering when the fleet is busy', () => {
    expect(fleetHosts({ ...report, busy: true })[0]).toMatchObject({ name: 'kite6', job: 'rendering' });
    expect(fleetHosts({ ...report, busy: true })[1]?.job).toBeUndefined();
    expect(fleetHosts(report)[0]?.job).toBeUndefined();
  });

  it('takes the default host from the child first, and names H3 cards for the operator', () => {
    expect(defaultHost({ ...report, default_host: 'kite9', lanes: [] })).toBe('kite9');
    expect(defaultHost({ ...report, default_host: null })).toBeNull();
    expect(defaultHost({ ...report })).toBe('kite6');
    expect(modelWord('minimax/h3-int8')).toBe('MiniMax H3 int8');
    expect(modelWord('Comfy-Org/MiniMax-H3-FL2VA-comfy-bf16')).toBe('MiniMax H3 FL2VA bf16');
    expect(modelWord('Comfy-Org/MiniMax-H3-Ref2VA-comfy-int8')).toBe('MiniMax H3 Ref2VA int8');
    expect(modelWord('minimax/h3')).toBe('MiniMax H3');
    expect(modelWord('qwen/chat')).toBe('qwen/chat');
  });

  it('tells cards of one family apart by what each adds', () => {
    const ltx = (model: string, extra: object = {}) => ({ model, family: 'ltx-2.5', display_name: 'LTX-2.5', default_steps: 8, default_seconds: 5, fps: 24, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, ...extra });
    const named: ReadinessReport = {
      ready: true,
      api_reachable: true,
      engines: [
        ltx('Lightricks/LTX-2.5-distilled-comfy-int8', { pipelines: ['distilled_two_stage', 'retake', 'extend'] }),
        ltx('Lightricks/LTX-2.5-distilled-inpaint-comfy-int8', { pipelines: ['distilled_two_stage', 'inpaint'] }),
        ltx('Lightricks/LTX-2.5-distilled-motion-comfy-int8', { display_name: null, pipelines: ['motion_tracks'] }),
        ltx('Lightricks/LTX-2.5-distilled-union-comfy-int8', { union_control: true }),
        ltx('Lightricks/LTX-2.5-distilled-dfr-comfy-int8', { pipelines: ['dfr'] }),
        ltx('Lightricks/LTX-2.5-dev-comfy-int8', { transformer_variant: 'dev', pipelines: ['dev_two_stage', 'hq_two_stage'] }),
        ltx('dgrauet/LTX-2.5-distilled-mlx-q4'),
        { model: 'Comfy-Org/MiniMax-H3-Ref2VA-comfy-int8-encoders-int8', display_name: 'MiniMax H3', default_steps: 4, default_seconds: 4, fps: 24, canvas_multiple: 16, trained_short_edge: 768, draft_short_edge: 512 },
      ],
      lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['Lightricks/LTX-2.5-distilled-comfy-int8'] }],
    };
    expect(modelWord('Lightricks/LTX-2.5-distilled-comfy-int8', named)).toBe('LTX-2.5 · Distilled');
    expect(modelWord('Lightricks/LTX-2.5-distilled-inpaint-comfy-int8', named)).toBe('LTX-2.5 · Inpaint and expand');
    expect(modelWord('Lightricks/LTX-2.5-distilled-motion-comfy-int8', named)).toBe('LTX-2.5 · Motion paths');
    expect(modelWord('Lightricks/LTX-2.5-distilled-union-comfy-int8', named)).toBe('LTX-2.5 · Union guides');
    expect(modelWord('Lightricks/LTX-2.5-distilled-dfr-comfy-int8', named)).toBe('LTX-2.5 · Detailing');
    expect(modelWord('Lightricks/LTX-2.5-dev-comfy-int8', named)).toBe('LTX-2.5 · Dev and high quality');
    expect(modelWord('dgrauet/LTX-2.5-distilled-mlx-q4', named)).toBe('LTX-2.5 · Apple');
    expect(modelWord('Comfy-Org/MiniMax-H3-Ref2VA-comfy-int8-encoders-int8', named)).toBe('MiniMax H3 · References, smaller encoders');
    // A card the bounded report does not describe still reads apart by its id.
    expect(modelWord('Lightricks/LTX-2.5-distilled-union-comfy-int8')).toBe('LTX-2.5 · Union guides');
    expect(modelWord('Lightricks/LTX-2.5-distilled-motion-comfy-int8')).toBe('LTX-2.5 · Motion paths');
    // A placement may still be loading, so only the default card's host,
    // which the child names from ready instances, is called ready.
    expect(cardHost('Lightricks/LTX-2.5-distilled-comfy-int8', named)).toEqual({ node: 'kite6', ready: false });
    expect(cardHost('Lightricks/LTX-2.5-distilled-comfy-int8', { ...named, default_model: 'Lightricks/LTX-2.5-distilled-comfy-int8', default_host: 'kite6' })).toEqual({ node: 'kite6', ready: true });
    expect(cardHost('Lightricks/LTX-2.5-distilled-comfy-int8', { ...named, default_model: 'Lightricks/LTX-2.5-distilled-comfy-int8', default_host: null })).toEqual({ node: 'kite6', ready: false });
    expect(cardHost('Lightricks/LTX-2.5-dev-comfy-int8', named)).toBeNull();
  });

  it('marks every retained host offline while the studio is unreachable', () => {
    expect(fleetHosts(report, true).every((host) => host.offline === true)).toBe(true);
    expect(fleetHosts(report).some((host) => host.offline === true)).toBe(false);
  });

  it('says a placement without a ready host is loading, not absent', () => {
    const report: ReadinessReport = { ready: false, api_reachable: true, default_model: 'ltx', default_host: null, lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['ltx'] }] };
    expect(unreadyWord('ltx', report)).toBe('loading on kite6');
    expect(unreadyWord('other', report)).toBe('not placed');
    expect(unreadyWord(null, report)).toBe('not placed');
  });
});
