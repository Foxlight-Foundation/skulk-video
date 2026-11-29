import { prepareMotionStory } from '../../stories/motion';
import { prepareUnionStory } from '../../stories/union';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { setClient } from '../../api/instance';
import type { RenderPlan, StudioClient } from '../../api';
import { useAssetsStore, useComposerStore, useReadinessStore, useRenderStore } from '../../state';
import { fakeClient } from '../../stories/fakeClient';
import { Stage } from '../../stories/helpers';
import { Compose } from './Compose';

const plan: RenderPlan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6', lane: 'comfy-cuda', estimated_seconds: 300, license_notice: 'Open-weight use is territorially scoped by the MiniMax license. Skulk fetches weights only on your request.' };

const withPlanning = (): StudioClient => {
  const client = fakeClient();
  return {
    ...client,
    plan: () => Promise.resolve(plan),
    render: { ...client.render, start: (input: { seed?: number | null }) => Promise.resolve({ operation_id: String(input.seed ?? 0), state: 'queued' as const, submission: 'pending' as const, submitted_at: Math.floor(Date.now() / 1000), updated_at: 1, stale: false, input_digest: 'd' }) },
  };
};

const meta = {
  title: 'Screens/Compose',
  component: Compose,
  parameters: { layout: 'fullscreen' },
  decorators: [(Story) => <Stage $width="1280px">{Story()}</Stage>],
} satisfies Meta<typeof Compose>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Draft: Story = {
  decorators: [
    (Story) => {
      setClient(withPlanning());
      useComposerStore.getState().reset();
      useComposerStore.getState().setPrompt('A red fox trots across a snowy meadow at dawn, low sun, gentle wind in the grass, birdsong.');
      useReadinessStore.setState({ report: { ready: true, api_reachable: true, clip_seconds: [4, 15], default_model: 'minimax/h3-int8', lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }] } });
      useAssetsStore.setState({ assets: [{ sha256: 'a'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 2100000, added_at: 1, label: 'keyframe_dawn.png', width: 1536, height: 1024 }], count: 1 });
      useRenderStore.setState({ rows: [], listedAt: 1 });
      return Story();
    },
  ],
};

export const WithTakes: Story = {
  decorators: [
    (Story) => {
      setClient(withPlanning());
      useComposerStore.getState().reset();
      useComposerStore.getState().setPrompt('A red fox trots across a snowy meadow at dawn.');
      useRenderStore.setState({
        rows: [
          { operation_id: 'run', state: 'running', submission: 'accepted', submitted_at: Math.floor(Date.now() / 1000) - 18, updated_at: 1, stale: false, input_digest: 'd', progress: 0.3, stage: 'sampling · step 2 of 4', input: { prompt: 'A red fox', seed: 8 } },
          { operation_id: 'q', state: 'queued', submission: 'accepted', submitted_at: Math.floor(Date.now() / 1000), updated_at: 1, stale: false, input_digest: 'd', queue_position: 1, input: { prompt: 'A red fox', seed: 9 } },
          { operation_id: 'r2', state: 'succeeded', submission: 'accepted', submitted_at: 2, updated_at: 3, finished_at: 3, stale: false, input_digest: 'd', input: { prompt: 'A red fox trots across a snowy meadow at dawn.', seed: 7, plan_digest: 'p'.repeat(64) }, result: { job_id: 'j', video_path: 'renders/r2.mp4', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46, total_generation_time: 121 } },
          { operation_id: 'r1', state: 'failed', submission: 'accepted', submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', input: { prompt: 'Rain street', seed: 9 }, error: 'oom on kite6' },
          { operation_id: 'r0', state: 'succeeded', submission: 'accepted', submitted_at: 0, updated_at: 1, finished_at: 1, stale: false, input_digest: 'd', input: { prompt: 'Night harbour', seed: 3 }, result: { job_id: 'j0', video_path: 'renders/r0.mp4', sha256: 's', size_bytes: 1, width: 768, height: 768, frame_count: 145, fps: 24, seconds: 6, total_generation_time: 200 } },
        ],
        listedAt: 1,
      });
      return Story();
    },
  ],
};

/** Union's actual workflow editor in this workspace, with a selectable library clip. */
export const Union: Story = { decorators: [(Story) => { prepareUnionStory(); return <Story />; }] };

/** Motion path authoring and ordinary asset uploads in this workspace (no inference). */
export const Motion: Story = { decorators: [(Story) => { prepareMotionStory(); return <Story />; }] };
