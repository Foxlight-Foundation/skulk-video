import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Stack } from '../Stack';
import { DiffSection, Ins } from './DiffSection';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Refine/DiffSection',
  component: DiffSection,
  args: { name: 'integrated_multimodal_description', onAccept: fn(), onKeep: fn(), onDrop: fn(), children: null },
  decorators: [(Story) => <Stage $width="560px">{Story()}</Stage>],
} satisfies Meta<typeof DiffSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pending: Story = {
  args: {
    children: (
      <>
        <Ins>[Shot 1] Live-action, cinematic, a medium-wide shot captures</Ins> a red fox trotting across a snow-covered meadow at dawn.
      </>
    ),
  },
};

export const Accepted: Story = { args: { name: 'overall_soundscape', state: 'accepted', children: 'A gentle wind rustles through dry grass.' } };

export const Flagged: Story = {
  args: { name: 'non_diegetic_music', state: 'flagged', note: 'added · you said "no music"', children: 'A light, ethereal ambient pad at a slow tempo.' },
};

export const Rewrite: Story = {
  render: (args) => (
    <Stack gap={4}>
      <DiffSection {...args}>
        <Ins>[Shot 1] Live-action, cinematic, a medium-wide shot captures</Ins> a red fox trotting across a snow-covered meadow at dawn.
      </DiffSection>
      <DiffSection {...args} name="overall_soundscape" state="accepted">
        A gentle wind rustles through dry grass.
      </DiffSection>
      <DiffSection {...args} name="non_diegetic_music" state="flagged" note='added · you said "no music"'>
        A light, ethereal ambient pad at a slow tempo.
      </DiffSection>
    </Stack>
  ),
};
