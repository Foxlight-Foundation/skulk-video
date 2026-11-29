import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FleetCard } from './FleetCard';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Navigation/FleetCard',
  component: FleetCard,
  args: { title: 'Fleet ready', summary: 'kite6 · MiniMax H3 int8 resident · kite5 idle', onDetails: fn() },
  decorators: [(Story) => <Stage $width="400px">{Story()}</Stage>],
} satisfies Meta<typeof FleetCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};
export const Rendering: Story = { args: { state: 'rendering', title: 'Rendering on kite6', summary: 'Shot 01 · take 2 · 1 queued' } };
export const Offline: Story = { args: { state: 'offline', title: 'Skulk API unreachable', summary: 'check the node the studio is installed beside' } };
export const NoDetails: Story = { render: (args) => <FleetCard title={args.title} summary={args.summary} /> };
