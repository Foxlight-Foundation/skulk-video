import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { RegionEditor } from './RegionEditor';
import { Stage } from '../../stories/helpers';

/** A painted mask for the story: a soft white blob on black, drawn in the browser. */
const sampleMask = (): URL => {
  const canvas = document.createElement('canvas');
  canvas.width = 168;
  canvas.height = 96;
  const drawing = canvas.getContext('2d');
  if (drawing !== null) {
    drawing.fillStyle = '#000';
    drawing.fillRect(0, 0, 168, 96);
    drawing.fillStyle = '#fff';
    drawing.beginPath();
    drawing.ellipse(110, 40, 34, 24, 0.3, 0, Math.PI * 2);
    drawing.fill();
  }
  return new URL(canvas.toDataURL('image/png'));
};

const meta = {
  title: 'Compose/RegionEditor',
  component: RegionEditor,
  args: {
    mask: sampleMask(),
    source: 'take · seed 3993055562',
    onStop: () => undefined,
    shared: false,
    strength: null,
    defaultStrength: 1,
    strengthBounds: [0, 10],
    onStrength: () => undefined,
    start: null,
    end: null,
    defaultWindow: [0, 1],
    onWindow: () => undefined,
  },
  decorators: [(Story) => <Stage $width="440px">{Story()}</Stage>],
} satisfies Meta<typeof RegionEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every value live, starting at the card's defaults. */
export const Live: Story = {
  render: (args) => {
    const [strength, setStrength] = useState<number | null>(null);
    const [window, setWindow] = useState<[number | null, number | null]>([null, null]);
    return (
      <RegionEditor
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

/** The shot also follows a clip: one strength steers both. */
export const Shared: Story = { args: { shared: true } };
