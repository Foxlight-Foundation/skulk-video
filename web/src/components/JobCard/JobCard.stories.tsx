import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Stack } from '../Stack';
import { JobCard } from './JobCard';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Feedback/JobCard',
  component: JobCard,
  args: {
    title: 'Shot 01 · take 2',
    stage: 'sampling · step 2 of 4',
    pct: 30,
    elapsed: '18 s',
    eta: '4 min',
    host: 'kite6',
    next: 'queued next: take 3 (seed auto)',
    onCancel: fn(),
    onRetry: fn(),
  },
  decorators: [(Story) => <Stage $width="620px">{Story()}</Stage>],
} satisfies Meta<typeof JobCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = {};
export const Queued: Story = {
  args: { status: 'queued', stage: 'queued', pct: 0, elapsed: undefined, eta: undefined, next: 'behind take 2' },
};
export const Failed: Story = {
  args: { status: 'failed', stage: 'failed · oom on kite6', elapsed: '41 s', eta: undefined, retryLabel: 'Retry with 4 steps', next: undefined },
};

export const Queue: Story = {
  render: (args) => (
    <Stack gap={5}>
      <JobCard {...args} />
      <JobCard {...args} status="queued" stage="queued" title="Shot 01 · take 3" elapsed={undefined} eta={undefined} next="seed auto" />
      <JobCard {...args} status="failed" stage="failed · oom on kite6" title="Shot 02 · take 1" elapsed="41 s" eta={undefined} next={undefined} retryLabel="Retry with 4 steps" />
    </Stack>
  ),
};
