import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ModelPicker } from './ModelPicker';

const models = [
  { id: 'h3-int8', name: 'MiniMax H3', variant: 'resident', desc: 'video + audio · int8 · kite6', right: '~5 min', action: 'resident' as const },
  { id: 'wan', name: 'Wan 2.2', variant: 'I2V', desc: 'video only · place on kite5', right: 'place · 2 min', action: 'place' as const },
  { id: 'ltx', name: 'LTX-2', variant: 'I2V', desc: 'video only · not on this fleet yet', right: 'fetch · 9 GB', action: 'fetch' as const },
  { id: 'h3-fp8', name: 'MiniMax H3', variant: 'fp8', desc: 'video + audio · no host fits', right: 'no host', action: 'none' as const },
];

const meta = {
  title: 'Nodes/ModelPicker',
  component: ModelPicker,
  args: { models, value: 'h3-int8', onPick: () => undefined },
} satisfies Meta<typeof ModelPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [value, setValue] = useState<string | undefined>(args?.value);
  return <ModelPicker {...meta.args} {...args} value={value} onPick={setValue} />;
};

export const Fleet: Story = { render: (args) => <Live {...args} /> };
