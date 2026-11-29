import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { NewRenderButton } from './NewRenderButton';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Actions/NewRenderButton',
  component: NewRenderButton,
  args: { hasWork: (): boolean => true, onStart: fn() },
  decorators: [(Story) => <Stage $width="320px">{Story()}</Stage>],
} satisfies Meta<typeof NewRenderButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** As it sits in the top bar. */
export const Idle: Story = {};

/** A draft with a prompt: one press asks before anything is discarded. */
export const Armed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'New render' }));
    await expect(canvas.getByRole('button', { name: /discard this draft/i })).toBeInTheDocument();
  },
};

/** Nothing written yet: it starts at once. */
export const EmptyDraft: Story = { args: { hasWork: (): boolean => false } };
