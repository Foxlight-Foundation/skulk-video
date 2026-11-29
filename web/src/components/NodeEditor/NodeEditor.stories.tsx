import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import styled from 'styled-components';
import { SegmentedControl } from '../SegmentedControl';
import { Stage } from '../../stories/helpers';
import { NodeEditor } from './NodeEditor';

const AsideLink = styled.button`
  font: inherit;
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
`;

const Writing = styled.textarea`
  width: 100%;
`;

const meta = {
  title: 'Nodes/NodeEditor',
  component: NodeEditor,
  args: { title: 'MODE', x: 24, y: 24, onClose: fn() },
  decorators: [(Story) => <Stage $relative $height="200px">{Story()}</Stage>],
} satisfies Meta<typeof NodeEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One control under the node it edits; Escape or a press outside closes it. */
export const Mode: Story = {
  args: {
    children: (
      <SegmentedControl
        options={[
          { label: 'auto', value: 'auto' },
          { label: 'text', value: 't2va' },
          { label: 'frames', value: 'fl2va' },
          { label: 'refs', value: 'ref2va' },
        ]}
        value="fl2va"
        onChange={fn()}
        aria-label="Mode"
      />
    ),
  },
};

/** Placed above its anchor: the frame has no room beneath the node. */
export const Above: Story = {
  args: { y: 170, placement: 'above', children: <Writing aria-label="Prompt" defaultValue="A red fox trots across a snowy meadow at dawn." rows={2} /> },
};

/** Kept inside the frame sideways: anchored past the right edge of a 480 px frame, clamped back in. */
export const Clamped: Story = {
  args: { x: 400, within: 480, children: <Writing aria-label="Prompt" defaultValue="A red fox trots across a snowy meadow at dawn." rows={2} /> },
  decorators: [(Story) => <Stage $relative $width="480px" $height="200px">{Story()}</Stage>],
};

export const WithAside: Story = {
  args: {
    title: 'PROMPT',
    width: 420,
    aside: <AsideLink type="button">open in compose →</AsideLink>,
    children: <Writing aria-label="Prompt" defaultValue="A red fox trots across a snowy meadow at dawn." rows={4} />,
  },
};
