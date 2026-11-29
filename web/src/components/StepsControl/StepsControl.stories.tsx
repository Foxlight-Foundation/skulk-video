import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { StepsControl } from './StepsControl';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Forms/StepsControl',
  component: StepsControl,
  args: { value: 4, onChange: () => undefined },
  decorators: [(Story) => <Stage $width="220px">{Story()}</Stage>],
} satisfies Meta<typeof StepsControl>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [value, setValue] = useState(args?.value ?? 4);
  return <StepsControl {...meta.args} {...args} value={value} onChange={setValue} />;
};

export const Fast: Story = { render: (args) => <Live {...args} /> };
export const Full: Story = { render: (args) => <Live {...args} />, args: { value: 8 } };
