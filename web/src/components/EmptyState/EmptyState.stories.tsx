import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { EmptyState } from './EmptyState';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Feedback/EmptyState',
  component: EmptyState,
  args: {
    title: 'No references yet',
    body: 'Drop images, clips or audio. They attach to this shot.',
    action: 'Browse library',
    onAction: fn(),
  },
  decorators: [(Story) => <Stage $width="420px">{Story()}</Stage>],
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DropTarget: Story = { args: { dashed: true } };
export const Solid: Story = { args: { title: 'No renders today', body: 'Plan a shot to start.', action: undefined } };
