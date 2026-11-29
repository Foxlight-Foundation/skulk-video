import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Stack } from '../Stack';
import { FleetStatus } from './FleetStatus';

const meta = {
  title: 'Navigation/FleetStatus',
  component: FleetStatus,
  args: { onClick: fn() },
  argTypes: { state: { control: 'radio', options: ['ready', 'rendering', 'offline'] } },
} satisfies Meta<typeof FleetStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = { args: { state: 'ready', hosts: 2 } };
export const Rendering: Story = { args: { state: 'rendering', queued: 1 } };
export const Offline: Story = { args: { state: 'offline' } };

export const States: Story = {
  render: (args) => (
    <Stack direction="row" gap={4} align="center">
      <FleetStatus {...args} state="ready" hosts={2} />
      <FleetStatus {...args} state="rendering" queued={1} />
      <FleetStatus {...args} state="offline" />
    </Stack>
  ),
};
export const NamedHost: Story = { args: { state: 'ready', host: 'kite6' } };
export const WithMeta: Story = { args: { state: 'rendering', queued: 1, meta: '2 hosts' } };
export const Checking: Story = { args: { state: 'checking' } };
export const NotReady: Story = { args: { state: 'not-ready' } };
