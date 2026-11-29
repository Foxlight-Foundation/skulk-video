import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AddTile } from './AddTile';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Media/AddTile',
  component: AddTile,
  args: { label: '+ New render', onClick: fn() },
  decorators: [(Story) => <Stage $width="220px">{Story()}</Stage>],
} satisfies Meta<typeof AddTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NewTake: Story = {};
export const Square: Story = { args: { label: '+', aspect: '1:1' }, decorators: [(Story) => <Stage $width="120px">{Story()}</Stage>] };
/** The cell beside the takes in the renders gallery: the tile's shape and its foot, so it stands as tall. */
export const BesideTheTakes: Story = { args: { aspect: '4:3', captioned: true } };
