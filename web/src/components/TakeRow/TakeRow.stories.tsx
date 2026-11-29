import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { TakeRow } from './TakeRow';
import { Stack } from '../Stack';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Media/TakeRow',
  component: TakeRow,
  args: { label: 'take 4', meta: 'seed 7 · 4.46 s', onClick: fn(), onDelete: fn() },
  decorators: [(Story) => <Stage $width="380px">{Story()}</Stage>],
} satisfies Meta<typeof TakeRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Selected: Story = { args: { selected: true, starred: true } };
export const Running: Story = { args: { label: 'take 5', meta: 'seed auto', status: 'running' } };
export const Failed: Story = { args: { label: 'take 1', meta: '15 s', status: 'failed' } };
/** A kept take says so at the row's end. */
export const Kept: Story = { args: { label: 'take 9', meta: 'seed 11 · 4.46 s', kept: true } };
/** A take whose clip was removed to make room. */
export const Removed: Story = { args: { label: 'take 10', meta: 'seed 12', status: 'removed' } };
/** Waiting its turn: no delete, a quiet word. */
export const Queued: Story = { args: { label: 'take 6', meta: 'seed 8', status: 'queued' } };
/** Stopped by the person: quiet, not red. */
export const Cancelled: Story = { args: { label: 'take 7', meta: 'seed 9', status: 'cancelled' } };
/** Its submission never confirmed. */
export const Uncertain: Story = { args: { label: 'take 8', meta: 'seed 10', status: 'uncertain' } };
export const Takes: Story = {
  render: (args) => (
    <Stack gap={3}>
      <TakeRow {...args} label="take 5" meta="seed auto" status="running" />
      <TakeRow {...args} label="take 4" meta="seed 7 · 4.46 s" selected starred />
      <TakeRow {...args} label="take 3" meta="seed 41 · 4.46 s" />
      <TakeRow {...args} label="take 2" meta="seed 12 · 4.46 s" />
      <TakeRow {...args} label="take 1" meta="seed 7 · 4.46 s" />
    </Stack>
  ),
};
