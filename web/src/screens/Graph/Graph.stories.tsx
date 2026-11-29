import { prepareMotionStory } from '../../stories/motion';
import { prepareUnionStory } from '../../stories/union';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { setClient } from '../../api/instance';
import { useComposerStore, useGraphStore, useReadinessStore, useRefinerStore, useRenderStore, useSessionStore } from '../../state';
import { fakeClient } from '../../stories/fakeClient';
import { Stage } from '../../stories/helpers';
import { Graph } from './Graph';

const meta = {
  title: 'Screens/Graph',
  component: Graph,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => {
      setClient(fakeClient());
      useSessionStore.setState({ view: 'graph' });
      useGraphStore.setState({ positions: {}, selected: null, collapsed: [], viewport: { x: 0, y: 0, zoom: 1 } });
      useComposerStore.getState().reset();
      useComposerStore.getState().setPrompt('A red fox trots across a snowy meadow at dawn, low sun, gentle wind, birdsong.');
      useComposerStore.getState().addReference({ role: 'first_frame', sha256: 'a'.repeat(64), label: 'keyframe_dawn.png', kind: 'image' });
      useComposerStore.getState().addReference({ role: 'reference', sha256: 'c'.repeat(64), label: 'wind_meadow.wav', kind: 'audio' });
      useComposerStore.getState().setSeconds(4);
      useComposerStore.getState().setAspect('16:9');
      useComposerStore.getState().setSteps(4);
      useComposerStore.getState().setSeed(7);
      useRefinerStore.setState({ operationId: 'r', status: { operation_id: 'r', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' } });
      useRenderStore.setState({ rows: [] });
      useReadinessStore.setState({
        report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', default_host: 'kite6', video_models: ['minimax/h3-int8', 'minimax/h3-bf16'], clip_seconds: [4, 15], lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }, { node: 'kite5', backends: ['comfy-rocm'] }] },
      });
      return (
        <Stage $width="1280px" $height="860px">
          <Story />
        </Stage>
      );
    },
  ],
} satisfies Meta<typeof Graph>;

export default meta;
type Story = StoryObj<typeof meta>;

export const GuideRunning: Story = {};

/** Sixteen references, the contract's most: the sources list scrolls and stays above the intent node. */
export const ManyReferences: Story = {
  decorators: [
    (Story) => {
      for (let index = 0; index < 14; index += 1) {
        useComposerStore.getState().addReference({ role: 'reference', sha256: String.fromCharCode(100 + index).repeat(64), label: `reference_${String(index + 1).padStart(2, '0')}.png`, kind: 'image' });
      }
      return <Story />;
    },
  ],
};

/** A 960px window: the chain keeps its width and the frame scrolls sideways to the output node. */
export const NarrowWindow: Story = {
  decorators: [
    (Story) => (
      <Stage $width="960px" $height="860px">
        <Story />
      </Stage>
    ),
  ],
};

/** The operator moved the model and the output and folded the sources; the wires follow the ports. */
export const Rearranged: Story = {
  decorators: [
    (Story) => {
      useGraphStore.setState({ positions: { model: { x: 660, y: 330 }, output: { x: 1040, y: 420 } }, selected: 'model', collapsed: ['sources'], viewport: { x: 24, y: 10, zoom: 0.85 } });
      useRefinerStore.getState().dismiss();
      return <Story />;
    },
  ],
};

/** A planned shot: the model node carries the plan's estimate, every fact is a button that opens its editor. */
export const Planned: Story = {
  decorators: [
    (Story) => {
      useRefinerStore.getState().dismiss();
      useComposerStore.setState({
        plan: { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 'fl2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: 'turbo_fl2v_4step_768p', seed: 7, audio: true, render_host: 'kite6', estimated_seconds: 272 },
      });
      return <Story />;
    },
  ],
};

/** A three-take sweep hangs off the output; the model node's engine chain is unfolded. */
export const SweepAndChain: Story = {
  decorators: [
    (Story) => {
      useRefinerStore.getState().dismiss();
      useGraphStore.setState({ expanded: ['model'], viewport: { x: -80, y: 20, zoom: 0.85 } });
      useComposerStore.setState({
        takes: 3,
        plan: { plan_digest: 'p'.repeat(64), model: 'minimax/h3-int8', display_name: 'MiniMax H3', mode: 'fl2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: 'turbo_fl2v_4step_768p', seed: 7, audio: true, render_host: 'kite6', estimated_seconds: 272 },
      });
      useRenderStore.setState({
        rows: [
          { operation_id: 'c', state: 'queued', submission: 'accepted', submitted_at: 3, updated_at: 3, stale: false, input_digest: 'd', input: { prompt: 'x', batch: 's', seed: 9 } },
          { operation_id: 'b', state: 'running', submission: 'accepted', submitted_at: 3, updated_at: 4, stale: false, input_digest: 'd', progress: 0.5, stage: 'sampling', input: { prompt: 'x', batch: 's', seed: 8 } },
          { operation_id: 'a', state: 'succeeded', submission: 'accepted', submitted_at: 3, updated_at: 4, stale: false, input_digest: 'd', input: { prompt: 'x', batch: 's', seed: 7 }, result: { job_id: 'j', video_path: 'renders/a.mp4', thumbnail_path: 'renders/a.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46 } },
        ],
      });
      return <Story />;
    },
  ],
};

/** Union's actual workflow editor in this workspace, with a selectable library clip. */
export const Union: Story = { decorators: [(Story) => { prepareUnionStory(); return <Story />; }] };

/** Motion path authoring and ordinary asset uploads in this workspace (no inference). */
export const Motion: Story = { decorators: [(Story) => { prepareMotionStory(); return <Story />; }] };
