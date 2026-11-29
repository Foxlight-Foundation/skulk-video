import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Slate, SlateField } from './Slate';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Forms/Slate',
  component: Slate,
  args: { children: null },
  decorators: [(Story) => <Stage $width="720px">{Story()}</Stage>],
} satisfies Meta<typeof Slate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Shot: Story = {
  render: () => (
    <Slate>
      <SlateField label="mode" value="image → video + audio" onClick={fn()} />
      <SlateField label="length" value="4 s · 107 fr" onClick={fn()} />
      <SlateField label="frame" value="16:9 · 1344×768" onClick={fn()} />
      <SlateField label="steps" value="4 · fastest" onClick={fn()} />
      <SlateField label="seed" value="7" accent="⟳" onClick={fn()} />
    </Slate>
  ),
};

export const ReadOnly: Story = {
  render: () => (
    <Slate>
      <SlateField label="host" value="kite6" />
      <SlateField label="model" value="MiniMax H3 · int8" />
    </Slate>
  ),
};
