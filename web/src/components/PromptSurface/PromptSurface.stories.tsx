import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { PromptSurface } from './PromptSurface';
import { Beneath, Stage } from '../../stories/helpers';

const meta = {
  title: 'Forms/PromptSurface',
  component: PromptSurface,
  args: { value: '', onChange: () => undefined, meta: 'draft saved' },
  decorators: [(Story) => <Stage $width="720px">{Story()}</Stage>],
} satisfies Meta<typeof PromptSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [value, setValue] = useState(args?.value ?? '');
  return <PromptSurface {...meta.args} {...args} value={value} onChange={setValue} />;
};

export const Empty: Story = { render: (args) => <Live {...args} /> };

export const Written: Story = {
  render: (args) => <Live {...args} />,
  args: {
    value: 'A red fox trots across a snowy meadow at dawn, low sun, gentle wind in the grass, birdsong.',
  },
};

export const Structured: Story = {
  render: (args) => <Live {...args} />,
  args: {
    structured: true,
    label: 'Shot 01 · refined',
    value:
      'integrated_multimodal_description: [Shot 1] Live-action, cinematic, a medium-wide shot captures a red fox trotting across a snow-covered meadow at dawn.\noverall_soundscape: A gentle wind rustles through dry grass.',
  },
};

export const WithChildren: Story = {
  render: (args) => (
    <Live {...args}>
      <Beneath>reference chips and the slate go here</Beneath>
    </Live>
  ),
  args: { value: 'A red fox at dawn.' },
};

/** Past nine tenths of the child's bound, the header counts what is left. */
export const NearTheLimit: Story = {
  args: { value: 'x'.repeat(7600), maxChars: 8000 },
};

/** Past it, the count is a warning: the child would refuse this prompt. */
export const OverTheLimit: Story = {
  args: { value: 'x'.repeat(8100), maxChars: 8000 },
};
