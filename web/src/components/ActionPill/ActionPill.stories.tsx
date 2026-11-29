import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ActionPill } from './ActionPill';

const meta = {
  title: 'Core/ActionPill',
  component: ActionPill,
  args: { children: 'RESIDENT · EVICT', onClick: fn() },
} satisfies Meta<typeof ActionPill>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Starlight: Story = {};
export const Foxlight: Story = { args: { tone: 'foxlight', children: 'PLACE · ~2 MIN' } };
export const Disabled: Story = { args: { tone: 'foxlight', children: 'PLACE · NO HOST FITS', disabled: true } };
