import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AddFile } from './AddFile';

const meta = {
  title: 'Inputs/AddFile',
  component: AddFile,
  args: { label: 'Add a clip', accept: 'video/mp4', onFiles: fn() },
} satisfies Meta<typeof AddFile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};
export const Busy: Story = { args: { busy: true } };
