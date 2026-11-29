import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { LengthSlider } from './LengthSlider';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Forms/LengthSlider',
  component: LengthSlider,
  args: { value: 6, onChange: () => undefined },
  decorators: [(Story) => <Stage $width="220px">{Story()}</Stage>],
} satisfies Meta<typeof LengthSlider>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [value, setValue] = useState(args?.value ?? 4);
  return <LengthSlider {...meta.args} {...args} value={value} onChange={setValue} />;
};

export const SixSeconds: Story = { render: (args) => <Live {...args} /> };
export const Shortest: Story = { render: (args) => <Live {...args} />, args: { value: 4 } };
export const Longest: Story = { render: (args) => <Live {...args} />, args: { value: 15 } };
