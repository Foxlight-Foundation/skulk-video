import type { AssetRecord, CardEngine, ReadinessReport } from '../api';
import { setClient } from '../api/instance';
import { useAssetsStore, useComposerStore, useReadinessStore, useRefinerStore, useRenderStore } from '../state';
import { fakeClient } from './fakeClient';

/** A browser-only upload fixture for the real Motion editor in both workspaces. */
export const prepareMotionStory = (): void => {
  const engine: CardEngine = { model: 'ltx-motion', family: 'ltx-2.5', display_name: 'LTX-2.5 · Motion Track', transformer_variant: 'distilled', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, min_short_edge: 128, min_seconds: 1, max_seconds: 120, default_seconds: 1, fps: 24, frame_grid_multiple: 8, frame_grid_offset: 1,
    motion_tracks: true, pipelines: ['motion_tracks'], pipeline_modes: { motion_tracks: ['fl2va'] }, decoders: ['convolutional'], decoder_modes: { convolutional: ['fl2va'] }, sampling_stage_steps: [8], pipeline_defaults: { motion_tracks: { base_steps: 8, sampler: 'euler_ancestral', sampling_stage_steps: [8] } } };
  const report: ReadinessReport = { ready: true, api_reachable: true, default_model: engine.model, video_models: [engine.model], engines: [engine], lanes: [{ node: 'GPU renderer', backends: ['comfy-cuda'], placed_models: [engine.model] }] };
  const assets: AssetRecord[] = [{ sha256: 'a'.repeat(64), kind: 'image', media_type: 'image/svg+xml', size_bytes: 256, label: 'Example opening', added_at: 1 }];
  const client = fakeClient(report);
  const preview = new URL(`data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#202840"/><circle cx="128" cy="256" r="44" fill="#e6a144"/><path d="M0 390L180 300 340 380 512 240V512H0" fill="#354567"/></svg>')}`);
  setClient({ ...client, assets: { ...client.assets, list: () => Promise.resolve({ count: assets.length, assets }), upload: async (file: Blob) => {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, '0')).join('');
    if (!assets.some((asset) => asset.sha256 === sha256)) assets.push({ sha256, kind: 'data', media_type: 'application/json', size_bytes: file.size, label: 'Saved motion paths', added_at: 2 });
    return { imported: sha256, count: assets.length, assets: [...assets] };
  } }, media: { ...client.media, asset: () => preview } });
  useComposerStore.getState().reset(engine.model);
  useComposerStore.getState().setPrompt('A fox follows the motion path from left to right.');
  useRefinerStore.getState().dismiss();
  useReadinessStore.setState({ report });
  useAssetsStore.setState({ assets, count: assets.length });
  useRenderStore.setState({ rows: [], listedAt: 1 });
};
