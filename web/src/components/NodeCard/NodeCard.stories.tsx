import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Port } from '../Port';
import { NodeCard } from './NodeCard';
import { MonoRow, Stage } from '../../stories/helpers';

const meta = {
  title: 'Nodes/NodeCard',
  component: NodeCard,
  args: { kind: 'SOURCES', x: 20, y: 20 },
  argTypes: { state: { control: 'radio', options: ['default', 'selected', 'running', 'error'] } },
  decorators: [(Story) => <Stage $relative $height="200px">{Story()}</Stage>],
} satisfies Meta<typeof NodeCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children: (
      <>
        <MonoRow>keyframe.png · IMG</MonoRow>
        <Port type="media" side="right" top={32} />
      </>
    ),
  },
};

export const Running: Story = {
  args: {
    kind: 'GUIDE · REFINE',
    state: 'running',
    footer: 'rewriting · 3 s',
    children: (
      <>
        <MonoRow>guide · base · H3</MonoRow>
        <Port type="media" side="left" top={42} />
        <Port type="prompt" side="right" top={42} />
      </>
    ),
  },
};

export const Selected: Story = { args: { kind: 'MODEL', state: 'selected', width: 280, children: <MonoRow>MiniMax H3 · FL2VA · int8</MonoRow> } };

export const Error: Story = {
  args: { kind: 'OUTPUT', state: 'error', children: <MonoRow>host ran out of memory · retry with 4 steps</MonoRow> },
};

export const Collapsed: Story = { args: { kind: 'NOTE', collapsed: true, meta: '1' } };

/** Drag the header, or focus it and use the arrow keys: the node follows the grid. */
export const Movable: Story = {
  args: { kind: 'MODEL', width: 280, x: 40, y: 30, onSelect: () => undefined, children: <MonoRow>drag the header · arrows nudge</MonoRow> },
  render: function Render(args) {
    const [position, setPosition] = useState({ x: args.x ?? 40, y: args.y ?? 30 });
    return <NodeCard {...args} x={position.x} y={position.y} onMove={setPosition} />;
  },
};
