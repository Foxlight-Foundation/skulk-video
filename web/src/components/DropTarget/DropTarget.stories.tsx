import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { DropTarget } from './DropTarget';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Media/DropTarget',
  component: DropTarget,
  args: { title: 'Drop files here', hint: 'png · jpg · mp4 · wav', onDrop: fn(), onPick: fn() },
  decorators: [(Story) => <Stage $width="180px">{Story()}</Stage>],
} satisfies Meta<typeof DropTarget>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const DropOnly: Story = { render: (args) => <DropTarget title={args.title} hint={args.hint} onDrop={args.onDrop} /> };
