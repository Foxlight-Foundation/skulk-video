import type { Meta, StoryObj } from '@storybook/react-vite';
import { setClient } from '../../api/instance';
import { useRenderStore, useSessionStore } from '../../state';
import { fakeClient } from '../../stories/fakeClient';
import { Stage } from '../../stories/helpers';
import { Renders } from './Renders';

const now = Math.floor(Date.now() / 1000);
const done = (id: string, seed: number, prompt: string, batch: string | null, ago: number, width = 1344, height = 768) => ({
  operation_id: id,
  state: 'succeeded' as const,
  submission: 'accepted' as const,
  submitted_at: now - ago,
  updated_at: now - ago + 120,
  finished_at: now - ago + 120,
  stale: false,
  input_digest: 'd',
  input: { prompt, seed, ...(batch === null ? {} : { batch }) },
  result: { job_id: id, video_path: `renders/${id}.mp4`, sha256: 's', size_bytes: 1, width, height, frame_count: 107, fps: 24, seconds: 4.46, total_generation_time: 121 },
});

const meta = {
  title: 'Screens/Renders',
  component: Renders,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => {
      setClient(fakeClient());
      useSessionStore.setState({ view: 'renders' });
      useRenderStore.setState({
        partialBatch: null,
        rows: [
          { ...done('s4', 10, 'A red fox at dawn', 'sweep', 60), state: 'running', progress: 0.3, stage: 'sampling · step 2 of 4', result: undefined },
          done('s3', 9, 'A red fox at dawn', 'sweep', 300),
          done('s2', 8, 'A red fox at dawn', 'sweep', 600),
          done('s1', 7, 'A red fox at dawn', 'sweep', 900),
          { ...done('f1', 3, 'Rain street', null, 1800), state: 'failed', result: undefined, error: 'oom on kite6' },
          done('n1', 3, 'Night harbour', null, 3600, 768, 768),
          done('d1', 2, 'Desert push-in', null, 86400 * 2),
        ],
      });
      return (
        <Stage $width="1280px">
          <Story />
        </Stage>
      );
    },
  ],
} satisfies Meta<typeof Renders>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Gallery: Story = {};
