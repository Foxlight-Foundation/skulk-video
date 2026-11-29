import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Port } from './Port';
import { NodeFrame } from '../../stories/helpers';

const meta = {
  title: 'Nodes/Port',
  component: Port,
  args: { top: 20, onClick: fn() },
  argTypes: { type: { control: 'radio', options: ['media', 'prompt', 'control'] } },
  decorators: [
    (Story) => (
      <NodeFrame>{Story()}</NodeFrame>
    ),
  ],
} satisfies Meta<typeof Port>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Media: Story = { args: { type: 'media', label: 'media' } };
export const Prompt: Story = { args: { type: 'prompt', side: 'right', label: 'prompt' } };
export const Control: Story = { args: { type: 'control', label: 'control' } };
