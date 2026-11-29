import type { Meta, StoryObj } from '@storybook/react-vite';
import { Stack } from '../Stack';
import { ProgressBar } from './ProgressBar';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Feedback/ProgressBar',
  component: ProgressBar,
  args: { value: 30, 'aria-label': 'Rendering' },
  argTypes: { value: { control: { type: 'range', min: 0, max: 100 } } },
  decorators: [(Story) => <Stage $width="320px">{Story()}</Stage>],
} satisfies Meta<typeof ProgressBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Determinate: Story = {};
export const Complete: Story = { args: { value: 100 } };
export const Indeterminate: Story = { args: { indeterminate: true, height: 3 } };

export const Stages: Story = {
  render: () => (
    <Stack gap={5}>
      <ProgressBar value={10} aria-label="submitting" />
      <ProgressBar value={50} aria-label="sampling" />
      <ProgressBar value={90} aria-label="decoding" />
      <ProgressBar indeterminate height={3} aria-label="queued" />
    </Stack>
  ),
};
