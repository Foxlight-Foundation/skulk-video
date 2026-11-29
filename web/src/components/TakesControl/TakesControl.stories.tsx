import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { TakesControl } from './TakesControl';

const meta = {
  title: 'Forms/TakesControl',
  component: TakesControl,
  args: { value: 1, onChange: () => undefined },
} satisfies Meta<typeof TakesControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const One: Story = {
  render: (args) => {
    const [value, setValue] = useState(1);
    return <TakesControl {...args} value={value} onChange={setValue} />;
  },
};
export const Sweep: Story = {
  render: (args) => {
    const [value, setValue] = useState(4);
    return <TakesControl {...args} value={value} onChange={setValue} />;
  },
};
export const AtMax: Story = { args: { value: 8 } };
