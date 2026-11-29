import type { Meta, StoryObj } from '@storybook/react-vite';
import { ComposeBar } from './ComposeBar';
import { Button } from '../Button';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Nodes/ComposeBar',
  component: ComposeBar,
  args: {
    prompt: 'A red fox trots across a snowy meadow at dawn, low sun, gentle wind in the grass, birdsong.',
    facts: ['i2va', '4 s', '16:9', '4 steps', 'seed 7'],
    liveFact: 'guide running',
    actions: (
      <>
        <Button variant="secondary">Plan</Button>
        <Button variant="primary" shortcut="⌘↵">
          Render
        </Button>
      </>
    ),
  },
  decorators: [(Story) => <Stage $width="1000px">{Story()}</Stage>],
} satisfies Meta<typeof ComposeBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const GuideRunning: Story = {};
export const Quiet: Story = { args: { liveFact: undefined } };

/** The shot moved on since the last take: the bar says what. */
export const SinceTheLastTake: Story = {
  args: { prompt: 'A red fox trots across a snowy meadow at dawn, low sun, gentle wind in the grass, birdsong.', facts: ['fl2va', '8 s', '16:9', '20 steps', 'seed 7'], diff: ['length 4 → 8 s', 'quality 4 · turbo4 → 20', 'prompt'] },
};

/** A plan refusal stays under the facts until the next edit. */
export const Refused: Story = { args: { liveFact: undefined, refusal: 'Frames mode needs a start frame, an end frame or a keyframe. Attach one, or choose Auto' } };
