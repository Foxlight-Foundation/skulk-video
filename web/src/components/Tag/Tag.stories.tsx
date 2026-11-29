import type { Meta, StoryObj } from '@storybook/react-vite';
import { Stack } from '../Stack';
import { Tag } from './Tag';

const meta = {
  title: 'Core/Tag',
  component: Tag,
  args: { children: 'IMG' },
  argTypes: { tone: { control: 'radio', options: ['muted', 'star', 'live'] } },
} satisfies Meta<typeof Tag>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Muted: Story = {};
export const Star: Story = { args: { tone: 'star', children: '5 nodes · 4 wires' } };
export const Live: Story = { args: { tone: 'live', children: 'H3' } };

export const Tones: Story = {
  render: () => (
    <Stack direction="row" gap={3} align="center">
      <Tag>IMG</Tag>
      <Tag>AUD</Tag>
      <Tag tone="star">5 nodes · 4 wires</Tag>
      <Tag tone="live">H3</Tag>
    </Stack>
  ),
};
