import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ControlSettings } from './ControlSettings';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Compose/ControlSettings',
  component: ControlSettings,
  args: {
    noun: 'Follow',
    strength: null,
    defaultStrength: 1,
    strengthBounds: [0, 10],
    onStrength: () => undefined,
    strengthHint: 'How hard the render holds to the clip; lower loosens it, 0 turns it off.',
    start: null,
    end: null,
    defaultWindow: [0, 1],
    onWindow: () => undefined,
    windowHint: 'Which part of the render follows the clip, from 0 (the first step) to 1 (the last).',
  },
  decorators: [(Story) => <Stage $width="440px">{Story()}</Stage>],
} satisfies Meta<typeof ControlSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Both values live, starting at the card's defaults. */
export const Live: Story = {
  render: (args) => {
    const [strength, setStrength] = useState<number | null>(null);
    const [window, setWindow] = useState<[number | null, number | null]>([null, null]);
    return (
      <ControlSettings
        {...args}
        strength={strength}
        onStrength={setStrength}
        start={window[0]}
        end={window[1]}
        onWindow={(start, end) => {
          setWindow([start, end]);
        }}
      />
    );
  },
};

/** A window that stops before it starts is refused where it is typed. */
export const Clash: Story = { args: { start: 0.8, end: 0.2 } };
