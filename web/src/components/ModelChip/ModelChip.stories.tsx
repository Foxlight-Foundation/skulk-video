import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ModelChip } from './ModelChip';

const meta = {
  title: 'Navigation/ModelChip',
  component: ModelChip,
  args: { name: 'MiniMax H3', abbr: 'H3', meta: 'int8 · kite6', onClick: fn() },
} satisfies Meta<typeof ModelChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Placed: Story = {};
export const Unplaced: Story = { args: { meta: 'not placed' } };
/** A take that recorded no card, from when it could have run on either family. */
export const Unrecorded: Story = { args: { name: 'card not recorded', abbr: undefined, meta: 'the fleet default then' } };
