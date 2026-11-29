import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Toggle } from './Toggle';

const meta = {
  title: 'Forms/Toggle',
  component: Toggle,
  args: { on: true, label: 'Generate audio', onChange: () => undefined },
} satisfies Meta<typeof Toggle>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [on, setOn] = useState(args?.on ?? false);
  return <Toggle {...meta.args} {...args} on={on} onChange={setOn} />;
};

export const On: Story = { render: (args) => <Live {...args} /> };
export const Off: Story = { render: (args) => <Live {...args} />, args: { on: false } };
export const Disabled: Story = { args: { disabled: true } };
