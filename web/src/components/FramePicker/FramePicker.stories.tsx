import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { FramePicker } from './FramePicker';
import type { AspectRatio } from './FramePicker.types';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Forms/FramePicker',
  component: FramePicker,
  args: { value: '16:9', size: '1344×768', onChange: () => undefined },
  decorators: [(Story) => <Stage $width="220px">{Story()}</Stage>],
} satisfies Meta<typeof FramePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [value, setValue] = useState<AspectRatio | null>(args?.value === undefined ? '16:9' : args.value);
  return <FramePicker {...meta.args} {...args} value={value} onChange={setValue} />;
};

export const Wide: Story = { render: (args) => <Live {...args} /> };
export const Portrait: Story = { render: (args) => <Live {...args} />, args: { value: '9:16', size: '768×1344' } };
export const Square: Story = { render: (args) => <Live {...args} />, args: { value: '1:1', size: '1024×1024' } };
export const Classic: Story = { render: (args) => <Live {...args} />, args: { value: '4:3', size: '1152×864' } };
/** A custom frame (an exact size, or a ratio outside the presets) selects no preset; any preset can be chosen from here. */
export const Custom: Story = { render: (args) => <Live {...args} />, args: { value: null, size: '1200×700' } };
