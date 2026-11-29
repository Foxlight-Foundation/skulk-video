import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import { NodeCard } from '../NodeCard';
import { Port } from '../Port';
import { Wire } from '../Wire';
import { NodeCanvas } from './NodeCanvas';
import { MonoRow } from '../../stories/helpers';

const meta = {
  title: 'Nodes/NodeCanvas',
  component: NodeCanvas,
  args: { height: '360px', onAddNode: fn(), onFit: fn(), onTidy: fn(), zoom: 100, onZoom: fn(), onUndo: fn(), onRedo: fn(), canUndo: true, canRedo: false },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof NodeCanvas>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Graph: Story = {
  args: {
    wires: (
      <>
        <Wire from={[192, 62]} to={[300, 62]} type="media" />
        <Wire from={[192, 184]} to={[300, 102]} type="prompt" flowing />
        <Wire from={[486, 82]} to={[560, 82]} type="media" />
      </>
    ),
    children: (
      <>
        <NodeCard kind="SOURCES" x={20} y={30} width={172}>
          <MonoRow>keyframe.png · IMG</MonoRow>
          <Port type="media" side="right" top={32} />
        </NodeCard>
        <NodeCard kind="GUIDE · REFINE" x={20} y={150} width={172} state="running" footer="rewriting · 3 s">
          <MonoRow>guide · base · H3</MonoRow>
          <Port type="media" side="left" top={42} />
          <Port type="prompt" side="right" top={42} />
        </NodeCard>
        <NodeCard kind="MODEL" x={300} y={30} width={186} state="selected">
          <MonoRow>MiniMax H3 · FL2VA · int8</MonoRow>
          <MonoRow>i2va · 4 s · 16:9 · 4 steps</MonoRow>
          <Port type="media" side="left" top={32} />
          <Port type="prompt" side="left" top={72} />
          <Port type="media" side="right" top={52} />
        </NodeCard>
        <NodeCard kind="TAKE" title="01" x={560} y={30} width={166} meta="4.46 s">
          <MonoRow>seed 7</MonoRow>
          <Port type="media" side="left" top={52} />
        </NodeCard>
      </>
    ),
  },
};

export const Empty: Story = {};

/** The size read-out the graph screen shows before the legend. */
export const WithSummary: Story = { args: { summary: '5 nodes · 4 wires' } };

/** The view is the caller's: wheel to pan, control-wheel or pinch to zoom about the cursor, drag empty canvas to pan. */
export const Navigable: Story = {
  args: { ...Graph.args },
  render: function Render(args) {
    const [viewport, setViewport] = useState({ x: 60, y: 30, zoom: 0.8 });
    return (
      <NodeCanvas
        {...args}
        viewport={viewport}
        onViewport={setViewport}
        zoom={Math.round(viewport.zoom * 100)}
        onZoom={() => {
          setViewport({ x: 0, y: 0, zoom: 1 });
        }}
      />
    );
  },
};
