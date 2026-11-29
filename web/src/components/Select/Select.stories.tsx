import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Option, Select } from './Select';
import { Stage } from '../../stories/helpers';

const choices = ['generated', 'from reference', 'off'] as const;

const meta = {
  title: 'Forms/Select',
  component: Select,
  args: { label: 'audio', value: 'generated', open: false, onToggle: () => undefined },
  decorators: [(Story) => <Stage $height="200px">{Story()}</Stage>],
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [open, setOpen] = useState(args?.open ?? false);
  const [value, setValue] = useState<string>('generated');
  return (
    <Select
      {...meta.args}
      {...args}
      value={value}
      open={open}
      onToggle={() => {
        setOpen((on) => !on);
      }}
    >
      {choices.map((choice) => (
        <Option
          key={choice}
          selected={choice === value}
          meta={choice === 'generated' ? 'H3' : undefined}
          onSelect={() => {
            setValue(choice);
            setOpen(false);
          }}
        >
          {choice}
        </Option>
      ))}
    </Select>
  );
};

export const Closed: Story = { render: (args) => <Live {...args} /> };
export const Open: Story = { render: (args) => <Live {...args} />, args: { open: true } };
