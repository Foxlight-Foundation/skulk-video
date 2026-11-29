import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { NumberField } from './NumberField';
import { decimalIn } from './parsers';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Forms/NumberField',
  component: NumberField,
  args: { value: null, parse: decimalIn(0, 10), onCommit: () => undefined, placeholder: '1', label: 'Strength' },
  decorators: [(Story) => <Stage $width="240px">{Story()}</Stage>],
} satisfies Meta<typeof NumberField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Blank shows the default it takes; a typed value lands as it reads back. */
export const Live: Story = {
  render: (args) => {
    const [value, setValue] = useState<number | null>(null);
    return <NumberField {...args} value={value} onCommit={setValue} />;
  },
};

/** A unit after the number, and a stated range said when a value is refused. */
export const WithUnitAndRange: Story = {
  args: { label: 'Retake start', placeholder: '0', unit: 's', range: '0 to 120 s', parse: decimalIn(0, 120) },
  render: (args) => {
    const [value, setValue] = useState<number | null>(null);
    return <NumberField {...args} value={value} onCommit={setValue} />;
  },
};
