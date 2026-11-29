import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { SeedControl } from './SeedControl';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Forms/SeedControl',
  component: SeedControl,
  args: { value: 7, onNew: () => undefined, onLock: () => undefined },
  decorators: [(Story) => <Stage $width="220px">{Story()}</Stage>],
} satisfies Meta<typeof SeedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [value, setValue] = useState<number | 'auto'>(args?.value ?? 7);
  const [locked, setLocked] = useState(args?.locked ?? false);
  return (
    <SeedControl
      {...meta.args}
      {...args}
      value={value}
      locked={locked}
      onNew={() => {
        setValue(Math.floor(Math.random() * 100000));
      }}
      onLock={() => {
        setLocked((on) => !on);
      }}
    />
  );
};

export const Unlocked: Story = { render: (args) => <Live {...args} /> };
export const Locked: Story = { render: (args) => <Live {...args} />, args: { locked: true } };
export const Auto: Story = { render: (args) => <Live {...args} />, args: { value: 'auto' } };

/** With `onSet`, the seed can be typed, and Auto lets the plan choose again. */
export const Typeable: Story = {
  render: (args) => {
    const [value, setValue] = useState<number | 'auto'>(args.value);
    return <SeedControl {...meta.args} {...args} value={value} onSet={(seed) => { setValue(seed ?? 'auto'); }} />;
  },
};
