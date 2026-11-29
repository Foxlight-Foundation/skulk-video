import type { Meta, StoryObj } from '@storybook/react-vite';
import { setClient } from '../../api/instance';
import { useRenderStore, useSessionStore } from '../../state';
import { fakeClient } from '../../stories/fakeClient';
import { Stage } from '../../stories/helpers';
import { RenderDetail } from './RenderDetail';

const now = Math.floor(Date.now() / 1000);
const take = (id: string, seed: number, ago: number, state: 'succeeded' | 'running' = 'succeeded') => ({
  operation_id: id,
  state,
  submission: 'accepted' as const,
  submitted_at: now - ago,
  updated_at: now - ago + 120,
  finished_at: now - ago + 120,
  stale: false,
  input_digest: 'd',
  input: { prompt: 'integrated_multimodal_description: [Shot 1] Live-action, cinematic, a medium-wide shot captures a red fox trotting across a snow-covered meadow at dawn.\noverall_soundscape: A gentle wind rustles through dry grass. Distant birdsong. Soft crunching paws.', seed, batch: 'sweep', seconds: 4, aspect_ratio: '16:9', steps: 4, plan_digest: 'p'.repeat(64) },
  ...(state === 'succeeded' ? { result: { job_id: id, video_path: `renders/${id}.mp4`, sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46, audio_channels: 2, audio_sample_rate: 32000, total_generation_time: 121 } } : { stage: 'sampling · step 2 of 4', progress: 0.3 }),
});

const meta = {
  title: 'Screens/RenderDetail',
  component: RenderDetail,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => {
      setClient(fakeClient());
      useRenderStore.setState({ rows: [take('t5', 11, 60, 'running'), take('t4', 7, 3600 * 5), take('t3', 41, 3600 * 6), take('t2', 12, 3600 * 7), take('t1', 7, 3600 * 8)] });
      useSessionStore.setState({ view: 'detail', selectedRenderId: 't4' });
      return (
        <Stage $width="1280px">
          <Story />
        </Stage>
      );
    },
  ],
} satisfies Meta<typeof RenderDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Take: Story = {};

/**
 * A square take, the shape the fleet's H3 cards actually render. It is the
 * case that used to run past the fold: the stage now keeps its shape and
 * narrows to the height it was given.
 */
export const SquareTake: Story = {
  decorators: [
    (Story) => {
      const square = take('sq', 9, 600);
      const result = 'result' in square ? square.result : undefined;
      useRenderStore.setState({
        rows: [{ ...square, ...(result === undefined ? {} : { result: { ...result, width: 768, height: 768 } }) }],
      });
      useSessionStore.setState({ view: 'detail', selectedRenderId: 'sq' });
      return <Story />;
    },
  ],
};
