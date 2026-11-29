import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { VideoPlayer } from './VideoPlayer';
import styled from 'styled-components';
import { sampleClipUrl } from '../../stories/clip';
import { Rounded } from '../../stories/helpers';

/** A column with a height budget, the way the take view gives the player one. */
const Fit = styled(Rounded)`
  --player-fit: 420px;
`;

const meta = {
  title: 'Media/VideoPlayer',
  component: VideoPlayer,
  args: { resolution: '1344×768 · 24 FPS', 'aria-label': 'Take 1' },
  decorators: [(Story) => <Rounded $width="640px">{Story()}</Rounded>],
} satisfies Meta<typeof VideoPlayer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Poster: Story = {};

export const WithClip: Story = {
  render: (args) => {
    const [loop, setLoop] = useState(false);
    return (
      <VideoPlayer
        {...args}
        src="https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm"
        loop={loop}
        onLoopChange={setLoop}
      />
    );
  },
};

export const Portrait: Story = {
  args: { aspect: '9:16', resolution: '768×1344 · 24 FPS' },
  decorators: [(Story) => <Rounded $width="270px">{Story()}</Rounded>],
};

export const Square: Story = {
  args: { aspect: '1:1', resolution: '768×768 · 24 FPS' },
  decorators: [(Story) => <Rounded $width="420px">{Story()}</Rounded>],
};

export const Standard: Story = {
  args: { aspect: '4:3', resolution: '1024×768 · 24 FPS' },
  decorators: [(Story) => <Rounded $width="560px">{Story()}</Rounded>],
};

export const ExactSize: Story = {
  args: { aspect: { width: 1344, height: 768 } },
};

/**
 * A square render in a column that bounds the height: the stage keeps its
 * shape and narrows to fit rather than running past the fold. The take view
 * sets the same budget.
 */
export const FittedToTheRoom: Story = {
  args: { aspect: { width: 768, height: 768 }, channels: 2, resolution: '768×768 · 24 FPS' },
  decorators: [(Story) => <Fit $width="900px">{Story()}</Fit>],
};

/** A portrait render in the same budget: the narrow stage wraps its controls. */
export const PortraitFitted: Story = {
  args: { aspect: '9:16', channels: 2, resolution: '768×1344 · 24 FPS' },
  decorators: [(Story) => <Fit $width="900px">{Story()}</Fit>],
};

/**
 * The clip's own sound under the stage. The clip is a second of tone written
 * in the browser, so the bars are that sound's real shape; a click on them
 * seeks the clip, and the played part fills amber.
 */
export const WithWaveform: Story = {
  args: { src: sampleClipUrl(), waveform: true, channels: 1, resolution: '768×768 · 24 FPS', aspect: '1:1' },
};

/** A portrait clip inside a height budget: the waveform is as wide as the stage, no wider. */
export const PortraitWaveform: Story = {
  args: { src: sampleClipUrl(), waveform: true, channels: 1, resolution: '768×1344 · 24 FPS', aspect: '9:16' },
  decorators: [(Story) => <Fit $width="640px">{Story()}</Fit>],
};
