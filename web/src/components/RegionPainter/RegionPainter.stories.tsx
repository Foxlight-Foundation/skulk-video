import type { Meta, StoryObj } from '@storybook/react-vite';
import { RegionPainter } from './RegionPainter';
import { sampleClipUrl } from '../../stories/clip';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Takes/RegionPainter',
  component: RegionPainter,
  args: {
    video: new URL(sampleClipUrl()),
    width: 1344,
    height: 768,
    onUse: () => undefined,
    onCancel: () => undefined,
  },
  decorators: [(Story) => <Stage $width="720px">{Story()}</Stage>],
} satisfies Meta<typeof RegionPainter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Paint over the frame; the button wakes once something is painted. */
export const Paint: Story = {};

/** A square take. */
export const Square: Story = { args: { width: 768, height: 768 } };

/** The mask is on its way to the library. */
export const Busy: Story = { args: { busy: true } };

/** On the inpainting panel the painter speaks of a mask, not a regenerated region. */
export const InpaintMask: Story = { args: { purpose: 'inpaint' } };
