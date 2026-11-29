import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { MotionControls } from './MotionControls';
import type { MotionControlsProps } from './MotionControls.types';
import { Stage } from '../../stories/helpers';

const meta = { title: 'Compose/MotionControls', component: MotionControls, args: { value: null, references: [], assets: [{ sha256: 'a'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 1, label: 'Opening', added_at: 1 }, { sha256: 'b'.repeat(64), kind: 'data', media_type: 'application/json', size_bytes: 2048, label: 'Fox paths', added_at: 1 }], onChange: () => undefined, onSource: () => undefined }, decorators: [(Story) => <Stage $width="min(640px, calc(100vw - 32px))">{Story()}</Stage>] } satisfies Meta<typeof MotionControls>;
export default meta;
type Story = StoryObj<typeof meta>;
const Interactive = (args: MotionControlsProps) => {
  const [value, setValue] = useState(args.value);
  const [references, setReferences] = useState(args.references);
  return <MotionControls {...args} value={value} references={references} onChange={setValue} onSource={(role, asset) => { setReferences((previous) => [...previous.filter((item) => item.role !== role), ...(asset === null ? [] : [{ role, sha256: asset.sha256, label: asset.label ?? 'Motion input', kind: asset.kind }])]); }} />;
};
/** Full-timeline path media and opening images have separate roles. */
export const ImportPaths: Story = { render: (args) => <Interactive {...args} /> };
/** A missing library never silently attaches a default. */
export const Empty: Story = { args: { assets: [] }, render: (args) => <Interactive {...args} /> };
