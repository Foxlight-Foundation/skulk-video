import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { SegmentedControl } from './SegmentedControl';

const modes = [
  { label: 'Text → video', value: 't2va' },
  { label: 'Image → video', value: 'fl2va' },
  { label: 'Keyframes', value: 'keyframes' },
  { label: 'Extend', value: 'extend' },
] as const;

const meta = {
  title: 'Forms/SegmentedControl',
  component: SegmentedControl,
  args: { options: modes, value: 't2va', onChange: () => undefined, 'aria-label': 'Mode' },
} satisfies Meta<typeof SegmentedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [value, setValue] = useState<string>(args?.value ?? 't2va');
  return <SegmentedControl {...meta.args} {...args} value={value} onChange={setValue} />;
};

export const Mode: Story = { render: (args) => <Live {...args} /> };
export const Small: Story = {
  render: (args) => <Live {...args} />,
  args: {
    size: 'sm',
    options: [
      { label: 'Changes', value: 'changes' },
      { label: 'Refined', value: 'refined' },
      { label: 'Mine', value: 'mine' },
    ],
    value: 'refined',
    'aria-label': 'View',
  },
};

export const Pill: Story = {
  args: { shape: 'pill', options: [{ label: 'Simple', value: 'simple' }, { label: 'Graph', value: 'graph' }], value: 'graph', 'aria-label': 'View' },
};
