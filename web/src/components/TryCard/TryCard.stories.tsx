import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { TryCard } from './TryCard';
import { Grid, Stage } from '../../stories/helpers';

const meta = {
  title: 'Core/TryCard',
  component: TryCard,
  args: { title: 'A fox crossing fresh snow at dawn', body: 'one slow push-in, wind and crunching paws, no music', onPick: fn() },
  decorators: [(Story) => <Stage $width="280px">{Story()}</Stage>],
} satisfies Meta<typeof TryCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Three: Story = {
  decorators: [(Story) => <Stage $width="860px">{Story()}</Stage>],
  render: (args) => (
    <Grid $columns={3}>
      <TryCard {...args} />
      <TryCard {...args} title="Rain on a harbour at night" body="static wide, neon reflections, distant foghorn" />
      <TryCard {...args} title="Desert road, golden hour" body="drone push-in over dunes, warm wind" />
    </Grid>
  ),
};
