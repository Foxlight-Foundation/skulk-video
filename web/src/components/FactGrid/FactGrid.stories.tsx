import type { Meta, StoryObj } from '@storybook/react-vite';
import { FactGrid } from './FactGrid';
import { Stage } from '../../stories/helpers';

const plan = [
  { label: 'MODEL', value: 'MiniMax H3', meta: 'int8' },
  { label: 'MODE', value: 'text → video + audio' },
  { label: 'CLIP', value: '4 s · 107 fr' },
  { label: 'CANVAS', value: '1344×768' },
  { label: 'STEPS', value: '4 · fastest' },
  { label: 'SEED', value: '7 · locked' },
  { label: 'HOST', value: 'kite6 · cuda' },
  { label: 'VRAM', value: '18.2 / 24 GB' },
];

const meta = {
  title: 'Core/FactGrid',
  component: FactGrid,
  args: { items: plan },
  decorators: [(Story) => <Stage $width="340px">{Story()}</Stage>],
} satisfies Meta<typeof FactGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plan: Story = {};
export const InNode: Story = {
  args: {
    size: 'sm',
    items: [
      { label: 'MODE', value: 'i2va' },
      { label: 'LENGTH', value: '4 s' },
      { label: 'FRAME', value: '16:9 · 1344×768' },
      { label: 'STEPS', value: '4 · fastest' },
      { label: 'SEED', value: '7' },
      { label: 'AUDIO', value: 'generated' },
    ],
  },
  decorators: [(Story) => <Stage $width="252px">{Story()}</Stage>],
};
export const OneColumn: Story = { args: { columns: 1, items: plan.slice(0, 3) } };
