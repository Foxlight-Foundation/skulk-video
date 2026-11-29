import type { Meta, StoryObj } from '@storybook/react-vite';
import { Wire } from './Wire';
import { Svg } from '../../stories/helpers';

const meta = {
  title: 'Nodes/Wire',
  component: Wire,
  args: { from: [20, 30], to: [260, 90] },
  argTypes: { type: { control: 'radio', options: ['media', 'prompt', 'control'] } },
  decorators: [
    (Story) => (
      <Svg width={300} height={120}>
        {Story()}
      </Svg>
    ),
  ],
} satisfies Meta<typeof Wire>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Media: Story = {};
export const PromptFlowing: Story = { args: { type: 'prompt', flowing: true } };
export const Control: Story = { args: { type: 'control' } };
export const Active: Story = { args: { state: 'active' } };
export const InvalidDrop: Story = { args: { type: 'prompt', state: 'invalid' } };
