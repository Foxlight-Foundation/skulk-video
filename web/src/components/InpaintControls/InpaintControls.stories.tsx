import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { InpaintControls } from './InpaintControls';
import type { InpaintControlsProps } from './InpaintControls.types';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Compose/InpaintControls', component: InpaintControls,
  args: { value: { left: 0, top: 0 }, size: '640x512', assets: [{ sha256: 'a'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 2048, label: 'Street source', added_at: 1 }, { sha256: 'b'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 1024, label: 'Painted mask', added_at: 1 }], references: [], onChange: () => undefined, onSource: () => undefined, onSize: () => undefined },
  decorators: [(Story) => <Stage $width="min(640px, calc(100vw - 32px))">{Story()}</Stage>],
} satisfies Meta<typeof InpaintControls>;
export default meta;
type Story = StoryObj<typeof meta>;

const Interactive = (args: InpaintControlsProps) => {
  const [value, setValue] = useState(args.value);
  const [references, setReferences] = useState(args.references);
  const [size, setSize] = useState(args.size);
  return <InpaintControls {...args} value={value} size={size} references={references} onChange={setValue} onSize={setSize} onSource={(role, asset) => { setReferences((prior) => [...prior.filter((reference) => reference.role !== role && !(role === 'source' && reference.role === 'mask')), ...(asset === null ? [] : [{ role, sha256: asset.sha256, label: asset.label ?? asset.sha256.slice(0, 10), kind: asset.kind }])]); }} />;
};

/** No source is selected implicitly from the library. */
export const ChooseSource: Story = { render: (args) => <Interactive {...args} /> };
/** A static mask and explicit offsets describe canvas expansion. */
export const ExpandedCanvas: Story = { args: { value: { left: 64, top: 64 }, references: [{ role: 'source', sha256: 'a'.repeat(64), label: 'Street source', kind: 'video' }, { role: 'mask', sha256: 'b'.repeat(64), label: 'Painted mask', kind: 'image' }] }, render: (args) => <Interactive {...args} /> };
/** Uploaded moving masks remain clips with an exact worker-verified timeline. */
export const MovingMask: Story = { args: { references: [{ role: 'source', sha256: 'a'.repeat(64), label: 'Street source', kind: 'video' }, { role: 'mask', sha256: 'c'.repeat(64), label: 'Moving mask', kind: 'video' }], assets: [...meta.args.assets, { sha256: 'c'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1024, label: 'Moving mask', added_at: 1 }] }, render: (args) => <Interactive {...args} /> };
/** An empty library explains the required source and mask without a fallback. */
export const EmptyLibrary: Story = { args: { assets: [] }, render: (args) => <Interactive {...args} /> };

/** A source the library has read: its size, rate, frames and length are said. */
export const KnownClip: Story = {
  args: {
    assets: [{ sha256: 'a'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 2048, label: 'Street source', added_at: 1, width: 512, height: 512, fps: 24, frame_count: 121, seconds: 5.042 }],
    references: [{ role: 'source', sha256: 'a'.repeat(64), label: 'Street source', kind: 'video' }],
    fps: 24,
  },
  render: (args) => <Interactive {...args} />,
};
