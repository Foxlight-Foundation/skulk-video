import type { ReadinessReport, StudioClient } from '../api';

const empty = { operations: [], next_offset: null, active: 0, outstanding: 0 };

/** A client for stories: a ready two-host fleet, no renders, an empty library. */
export const fakeClient = (report?: Partial<ReadinessReport>): StudioClient =>
  ({
    readiness: () =>
      Promise.resolve({
        ready: true,
        api_reachable: true,
        default_model: 'minimax/h3-int8',
        lanes: [
          { node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] },
          { node: 'kite5', backends: ['comfy-rocm'], placed_models: [] },
        ],
        ...report,
      }),
    assets: { list: () => Promise.resolve({ count: 0, assets: [] }) },
    render: { list: () => Promise.resolve(empty) },
    refine: { list: () => Promise.resolve(empty) },
    media: {
      notice: () => new URL('http://127.0.0.1:1/s/story/notice'),
      noticeText: () => Promise.resolve('Skulk Video Studio\n\nMiniMax H3 is distributed under the MiniMax Model License. Open-weight use is territorially scoped.\n\nPowered by MiniMax H3.'),
      asset: (sha: string) => new URL(`http://127.0.0.1:1/s/story/media/assets/${sha}`),
      render: (path: string) => new URL(`http://127.0.0.1:1/s/story/media/renders/${path.split('/').pop() ?? ''}`),
    },
  }) as unknown as StudioClient;
