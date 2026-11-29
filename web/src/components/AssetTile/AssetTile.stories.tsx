import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AddAsset, AssetTile } from './AssetTile';
import { Grid, Stage } from '../../stories/helpers';

const meta = {
  title: 'Media/AssetTile',
  component: AssetTile,
  args: { name: 'keyframe_dawn.png', onClick: fn() },
  argTypes: { kind: { control: 'radio', options: ['image', 'clip', 'audio'] } },
  decorators: [(Story) => <Stage $width="96px">{Story()}</Stage>],
} satisfies Meta<typeof AssetTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Image: Story = {};
export const Selected: Story = { args: { selected: true } };
export const Clip: Story = { args: { kind: 'clip', label: 'clip · 6s', name: 'harbour.mp4' } };
export const Audio: Story = { args: { kind: 'audio', name: 'wind_loop.wav' } };

export const Library: Story = {
  render: () => (
    <Grid $columns={5} $width="480px">
      <AssetTile name="keyframe_dawn.png" onClick={fn()} />
      <AssetTile name="mid.png" selected onClick={fn()} />
      <AssetTile name="wind_loop.wav" kind="audio" onClick={fn()} />
      <AssetTile name="harbour.mp4" kind="clip" label="clip · 6s" onClick={fn()} />
      <AddAsset onClick={fn()} />
    </Grid>
  ),
};
export const Render: Story = { args: { kind: 'render', name: 'take-4.mp4', label: 'render · 4 s' } };

/** Validated path data is labeled as paths and has no video decoder. */
export const Paths: Story = { args: { kind: 'data', label: 'paths', name: 'fox-paths.json' } };
