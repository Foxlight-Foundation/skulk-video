import type { Meta, StoryObj } from '@storybook/react-vite';
import { NodeAssetRow } from './NodeAssetRow';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Nodes/NodeAssetRow',
  component: NodeAssetRow,
  args: { name: 'keyframe_dawn.png', tag: 'IMG' },
  decorators: [(Story) => <Stage $width="220px">{Story()}</Stage>],
} satisfies Meta<typeof NodeAssetRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Image: Story = {};
export const Audio: Story = { args: { name: 'wind_meadow.wav', tag: 'AUD' } };
/** A source names what it is to the shot. */
export const WithRole: Story = { args: { name: 'street.mp4', tag: 'CLIP', role: 'source clip' } };
