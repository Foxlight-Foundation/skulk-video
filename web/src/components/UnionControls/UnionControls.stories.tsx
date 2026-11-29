import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { UnionControls } from './UnionControls';
import type { UnionControlsProps } from './UnionControls.types';
import type { WorkflowDraft } from '../../state/composer.types';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Compose/UnionControls', component: UnionControls,
  args: {
    engine: { model: 'ltx-union', family: 'ltx-2.5', transformer_variant: 'distilled', default_steps: 8, canvas_multiple: 64, trained_short_edge: 768, draft_short_edge: 448, default_seconds: 1, fps: 24, union_control: true, union_guides: [{ kind: 'edges', modes: ['t2va', 'fl2va'] }, { kind: 'depth', modes: ['t2va', 'fl2va'] }, { kind: 'pose', modes: ['t2va', 'fl2va'] }] },
    mode: 't2va', value: null, assets: [{ sha256: 'a'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 2048, label: 'Street motion', added_at: 1 }], references: [], onChange: () => undefined, onSource: () => undefined,
  },
  decorators: [(Story) => <Stage $width="min(640px, calc(100vw - 32px))">{Story()}</Stage>],
} satisfies Meta<typeof UnionControls>;
export default meta;
type Story = StoryObj<typeof meta>;

const Interactive = (args: UnionControlsProps) => {
  const [value, setValue] = useState<WorkflowDraft['union_control']>(args.value);
  const [references, setReferences] = useState(args.references);
  return <UnionControls {...args} value={value} references={references} onChange={setValue} onSource={(_role, asset) => { setReferences(asset === null ? [] : [{ role: 'control', sha256: asset.sha256, label: asset.label ?? 'Guide clip', kind: 'video' }]); }} />;
};

/** Ordinary RGB clips use only the processors advertised by their exact pack. */
export const Raw: Story = { render: (args) => <Interactive {...args} /> };
/** Prepared maps explicitly bypass preprocessing while retaining influence controls. */
export const Prepared: Story = { args: { value: { guide: 'pose', preprocessed: true, adapter_strength: 1, guide_strength: 0.7 }, references: [{ role: 'control', sha256: 'a'.repeat(64), label: 'Pose map', kind: 'video' }] }, render: (args) => <Interactive {...args} /> };
/** An adapter without processor weights still admits explicitly prepared guides. */
export const PreparedOnly: Story = { args: { engine: { ...meta.args.engine, union_guides: [] } }, render: (args) => <Interactive {...args} /> };
/** An empty library leaves an explicit unselected clip instead of a hidden default. */
export const EmptyLibrary: Story = { args: { assets: [] }, render: (args) => <Interactive {...args} /> };
