import type { AssetRecord, CardEngine, ReadinessReport } from '../api';
import { setClient } from '../api/instance';
import { useAssetsStore, useComposerStore, useReadinessStore, useRefinerStore, useRenderStore } from '../state';
import { fakeClient } from './fakeClient';
import { sampleClipUrl } from './clip';

/** A complete Union editor fixture, shared by the real Simple and Graph screens. */
export const prepareUnionStory = (): void => {
  const engine: CardEngine = { model: 'ltx-union', family: 'ltx-2.5', display_name: 'LTX-2.5 · Union', transformer_variant: 'distilled', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, min_short_edge: 128, min_seconds: 1, max_seconds: 120, default_seconds: 1, fps: 24, frame_grid_multiple: 8, frame_grid_offset: 1,
    pipelines: ['distilled_two_stage', 'retake'], pipeline_modes: { distilled_two_stage: ['t2va', 'fl2va'], retake: ['ref2va'] }, decoders: ['convolutional'], decoder_modes: { convolutional: ['t2va', 'fl2va', 'ref2va'] }, sampling_stage_steps: [8, 3], union_control: true, union_guides: [{ kind: 'edges', modes: ['t2va', 'fl2va'] }, { kind: 'pose', modes: ['t2va', 'fl2va'] }, { kind: 'depth', modes: ['t2va', 'fl2va'] }] };
  const report: ReadinessReport = { ready: true, api_reachable: true, default_model: engine.model, video_models: [engine.model], engines: [engine], lanes: [{ node: 'GPU renderer', backends: ['comfy-cuda'], placed_models: [engine.model] }] };
  const assets: AssetRecord[] = [{ sha256: 'b'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 2048, label: 'Street motion', added_at: 1 }];
  const client = fakeClient(report);
  const preview = sampleClipUrl();
  setClient({ ...client, assets: { ...client.assets, list: () => Promise.resolve({ count: assets.length, assets }) }, media: { ...client.media, asset: () => new URL(preview) } });
  useComposerStore.getState().reset(engine.model);
  useComposerStore.getState().setPrompt('A fox follows the movement in the guide clip.');
  useRefinerStore.getState().dismiss();
  useReadinessStore.setState({ report });
  useAssetsStore.setState({ assets, count: assets.length });
  useRenderStore.setState({ rows: [], listedAt: 1 });
};
