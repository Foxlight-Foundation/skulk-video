import type { Meta, StoryObj } from '@storybook/react-vite';
import { MetaBadge } from './MetaBadge';

const meta = {
  title: 'Core/MetaBadge',
  component: MetaBadge,
  args: { children: 'SUCCEEDED · 5 H AGO' },
} satisfies Meta<typeof MetaBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Counts: Story = { args: { children: '5 NODES · 4 WIRES' } };
