import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { DeleteTake } from './DeleteTake';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Actions/DeleteTake',
  component: DeleteTake,
  args: { title: 'take · seed 7', onDelete: fn() },
  decorators: [(Story) => <Stage $width="320px">{Story()}</Stage>],
} satisfies Meta<typeof DeleteTake>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The labelled control, as it sits among a take's actions. */
export const Labelled: Story = {};

/** After one press: the label is the confirmation. */
export const Armed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /delete/i }));
    await expect(canvas.getByRole('button', { name: /for good/i })).toBeInTheDocument();
  },
};

/** The icon form for a tile corner or a row end. */
export const Compact: Story = { args: { compact: true } };

/** The icon armed into a pill. */
export const CompactArmed: Story = {
  args: { compact: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /delete/i }));
    await expect(canvas.getByRole('button', { name: /for good/i })).toBeInTheDocument();
  },
};
