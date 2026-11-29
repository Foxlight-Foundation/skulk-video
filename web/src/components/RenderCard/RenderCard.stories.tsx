import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { RenderCard } from './RenderCard';
import { sampleClipUrl } from '../../stories/clip';
import { Grid as TileGrid, Stage } from '../../stories/helpers';

const meta = {
  title: 'Media/RenderCard',
  component: RenderCard,
  args: {
    title: 'A red fox trots across a snowy meadow at dawn, low sun, gentle wind in the grass, birdsong.',
    meta: '768² · seed 7 · 2 min 01 s',
    tag: 'TAKE 1 · 4.46 s',
    onOpen: fn(),
    onSameSeed: fn(),
    onDelete: fn(),
  },
  decorators: [(Story) => <Stage $width="400px">{Story()}</Stage>],
} satisfies Meta<typeof RenderCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Hero: Story = {};
export const Compact: Story = { args: { size: 'sm', title: 'Night harbour · 6 s', tag: undefined, meta: undefined } };
export const Failed: Story = { args: { size: 'sm', status: 'failed', title: 'Rain street · 15 s', failure: 'failed · oom' } };
export const Square: Story = { args: { aspect: '1:1', tag: 'TAKE 2 · 4.00 s' } };
export const Portrait: Story = { args: { aspect: '9:16', tag: 'TAKE 3 · 6.00 s', meta: '768×1344 · seed 7 · 3 min 12 s' } };
export const Standard: Story = { args: { aspect: '4:3', tag: 'TAKE 4 · 4.00 s', meta: '1024×768 · seed 7 · 2 min 20 s' } };
export const ExactSize: Story = { args: { aspect: { width: 1344, height: 768 }, meta: '1344×768 · seed 7 · 2 min 01 s' } };
export const FailedHero: Story = { args: { status: 'failed', tag: undefined, meta: '768² · seed 7 · failed at step 3', failure: 'failed · oom' } };
export const Running: Story = { args: { status: 'running', tag: undefined, meta: 'sampling · step 2 of 4 · kite6' } };
export const RunningTile: Story = { args: { size: 'sm', status: 'running', title: 'take 5 · seed auto', stage: 'sampling · step 2 of 4', pct: 30, eta: 'about 4 min left' } };
/** Waiting its turn behind another take: the quiet word, no live pulse. */
export const QueuedTile: Story = { args: { size: 'sm', status: 'queued', title: 'take 6 · seed 8', eta: 'about 4 min once it starts' } };
/** Stopped by the person: quiet, not a failure. */
export const CancelledTile: Story = { args: { size: 'sm', status: 'cancelled', title: 'take 7 · seed 9', failure: 'cancelled' } };
/** Its submission never confirmed: quiet, it may not have started. */
export const UncertainTile: Story = { args: { size: 'sm', status: 'uncertain', title: 'take 8 · seed 10', failure: 'may not have started' } };
export const Starred: Story = { args: { size: 'sm', title: 'take 4 · seed 7 · 4.46 s', starred: true, tag: undefined, meta: undefined } };

/**
 * A take with a clip behind it: Play mounts the player in the card, in place
 * of the still, so the latest take is watched without leaving the screen.
 */
export const Playable: Story = { args: { src: sampleClipUrl(), channels: 1, fps: 24 } };

/** The same card after Play: the player has taken the frame's place. */
export const PlayingInPlace: Story = {
  args: { src: sampleClipUrl(), channels: 1, fps: 24 },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement);
    await userEvent.click(card.getByRole('button', { name: /^Play / }));
    await expect(card.getByRole('button', { name: /mute/i })).toBeInTheDocument();
  },
};

export const Grid: Story = {
  render: (args) => (
    <TileGrid $columns={2} $width="400px">
      <RenderCard {...args} size="sm" title="Night harbour · 6 s" />
      <RenderCard {...args} size="sm" status="failed" failure="failed · oom" title="Rain street · 15 s" />
    </TileGrid>
  ),
};

/** A take the person kept: its clip is never removed to make room. */
export const KeptTile: Story = { args: { size: 'sm', title: 'take 9 · seed 11 · 4.46 s', kept: true, tag: undefined, meta: undefined } };
/** A take whose clip was removed to make room for newer ones. */
export const RemovedTile: Story = { args: { size: 'sm', status: 'removed', title: 'take 10 · seed 12', failure: 'clip removed' } };
