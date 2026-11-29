import type { Meta, StoryObj } from '@storybook/react-vite';
import { Stack } from '../Stack';
import { StatusPill } from './StatusPill';

const meta = {
  title: 'Core/StatusPill',
  component: StatusPill,
  argTypes: {
    status: { control: 'radio', options: ['running', 'succeeded', 'queued', 'failed', 'idle', 'resident'] },
  },
} satisfies Meta<typeof StatusPill>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = { args: { status: 'running' } };
export const Succeeded: Story = { args: { status: 'succeeded' } };
export const Queued: Story = { args: { status: 'queued' } };
export const Failed: Story = { args: { status: 'failed', label: 'failed · oom' } };
export const Idle: Story = { args: { status: 'idle' } };
export const Resident: Story = { args: { status: 'resident', label: 'H3 resident' } };

export const AllStatuses: Story = {
  render: () => (
    <Stack direction="row" gap={4} align="center" wrap>
      <StatusPill status="running" />
      <StatusPill status="succeeded" />
      <StatusPill status="queued" />
      <StatusPill status="failed" label="failed · oom" />
      <StatusPill status="idle" />
      <StatusPill status="resident" label="H3 resident" />
    </Stack>
  ),
};
