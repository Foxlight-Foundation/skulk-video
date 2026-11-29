import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Stack } from '../Stack';
import { AddReference, ReferenceChip } from './ReferenceChip';

const meta = {
  title: 'Forms/ReferenceChip',
  component: ReferenceChip,
  args: { name: 'keyframe_dawn.png', role: 'start', onRemove: fn() },
  argTypes: { kind: { control: 'radio', options: ['image', 'audio', 'clip'] } },
} satisfies Meta<typeof ReferenceChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Start: Story = {};
export const Audio: Story = { args: { name: 'wind_loop.wav', role: 'audio ref', kind: 'audio' } };
export const Keyframe: Story = { args: { name: 'mid.png', role: '3 s' } };
export const Clip: Story = { args: { name: 'harbour.mp4', role: 'style', kind: 'clip' } };

export const Attached: Story = {
  render: () => (
    <Stack direction="row" gap={3} align="center" wrap>
      <ReferenceChip name="keyframe_dawn.png" role="start" onRemove={fn()} />
      <ReferenceChip name="mid.png" role="3 s" onRemove={fn()} />
      <ReferenceChip name="wind_loop.wav" role="audio ref" kind="audio" onRemove={fn()} />
      <AddReference onClick={fn()} />
    </Stack>
  ),
};

/** A separately verified motion asset carries a path role rather than encoded media. */
export const Paths: Story = { args: { name: 'fox-paths.json', role: 'motion paths', kind: 'data' } };
