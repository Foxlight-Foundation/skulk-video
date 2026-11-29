import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FleetPopover } from './FleetPopover';

const meta = {
  title: 'Navigation/FleetPopover',
  component: FleetPopover,
  args: {
    hosts: [
      { name: 'kite6', backend: 'comfy-cuda', resident: 'MiniMax H3 int8', vram: '18.2/24 GB', job: 'SHOT 01' },
      { name: 'kite5', backend: 'comfy-rocm', vram: '0/32 GB' },
    ],
    onPlace: fn(),
  },
} satisfies Meta<typeof FleetPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Rendering: Story = {};
export const Idle: Story = {
  args: {
    hosts: [
      { name: 'kite6', backend: 'comfy-cuda', resident: 'MiniMax H3 int8', vram: '18.2/24 GB' },
      { name: 'kite5', backend: 'comfy-rocm', vram: '0/32 GB' },
      { name: 'kite4', backend: 'comfy-rocm', vram: '0/128 GB', offline: true },
    ],
  },
};

export const DroppedMidRender: Story = {
  args: {
    hosts: [
      { name: 'kite6', backend: 'comfy-cuda', resident: 'MiniMax H3 int8', vram: '18.2/24 GB', job: 'SHOT 01' },
      { name: 'kite3', backend: 'mlx_serve-metal', resident: 'MiniMax H3 8-bit', vram: '0/24 GB', job: 'SHOT 02', offline: true },
    ],
  },
};
