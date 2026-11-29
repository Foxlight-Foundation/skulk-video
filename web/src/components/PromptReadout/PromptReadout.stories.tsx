import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { PromptReadout } from './PromptReadout';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Refine/PromptReadout',
  component: PromptReadout,
  args: {
    sections: [
      {
        key: 'integrated_multimodal_description',
        text: '[Shot 1] Live-action, cinematic, a medium-wide shot captures a red fox trotting across a snow-covered meadow at dawn. The low sun casts long, soft shadows across the undulating terrain…',
      },
      { key: 'overall_soundscape', text: 'A gentle wind rustles through dry grass. Distant birdsong. Soft crunching paws.' },
    ],
    onCopy: fn(),
  },
  decorators: [(Story) => <Stage $width="640px">{Story()}</Stage>],
} satisfies Meta<typeof PromptReadout>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const NoCopy: Story = { render: (args) => <PromptReadout sections={args.sections} /> };
