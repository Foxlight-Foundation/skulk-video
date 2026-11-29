import type { Meta, StoryObj } from '@storybook/react-vite';
import { setClient } from '../../api/instance';
import { useReadinessStore } from '../../state';
import { fakeClient } from '../../stories/fakeClient';
import { Stage } from '../../stories/helpers';
import { Settings } from './Settings';

const meta = {
  title: 'Screens/Settings',
  component: Settings,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => {
      setClient(fakeClient());
      useReadinessStore.setState({
        report: {
          ready: true,
          api_reachable: true,
          default_model: 'minimax/h3-int8',
          video_models: ['minimax/h3-int8', 'minimax/h3-bf16'],
          clip_seconds: [4, 15],
          lanes: [
            { node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] },
            { node: 'kite5', backends: ['comfy-rocm'], placed_models: [] },
          ],
        },
      });
      return (
        <Stage $width="1280px">
          <Story />
        </Stage>
      );
    },
  ],
} satisfies Meta<typeof Settings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Models: Story = {};

/** A card a newer Core describes in ways this release cannot read is named, not offered. */
export const UnreadableCard: Story = {
  decorators: [
    (Story) => {
      const report = useReadinessStore.getState().report;
      useReadinessStore.setState({ report: report && { ...report, unreadable_models: ['lightricks/ltx-next'] } });
      return <Story />;
    },
  ],
};
