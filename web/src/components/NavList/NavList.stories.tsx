import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { NavList } from './NavList';
import { Stage } from '../../stories/helpers';

const filters = [
  { label: 'All', value: 'all', count: 24 },
  { label: 'Images', value: 'images', count: 9 },
  { label: 'Clips', value: 'clips', count: 6 },
  { label: 'Audio', value: 'audio', count: 4 },
  { label: 'Renders', value: 'renders', count: 5 },
  { label: 'Starred', value: 'starred', count: 2 },
] as const;

const sections = [
  { label: 'Models', value: 'models' },
  { label: 'Fleet', value: 'fleet' },
  { label: 'Guides', value: 'guides' },
  { label: 'Defaults', value: 'defaults' },
  { label: 'Storage', value: 'storage' },
  { label: 'License', value: 'license' },
] as const;

const meta = {
  title: 'Navigation/NavList',
  component: NavList,
  args: { items: filters, value: 'all', onChange: () => undefined, kind: 'filters', 'aria-label': 'Library filters' },
  decorators: [(Story) => <Stage $width="180px">{Story()}</Stage>],
} satisfies Meta<typeof NavList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LibraryFilters: Story = {
  render: (args) => {
    const [value, setValue] = useState<string>(args.value);
    return <NavList {...args} value={value} onChange={setValue} />;
  },
};
export const SettingsSections: Story = {
  args: { items: sections, value: 'models', kind: 'sections', 'aria-label': 'Settings' },
  decorators: [(Story) => <Stage $width="200px">{Story()}</Stage>],
  render: (args) => {
    const [value, setValue] = useState<string>(args.value);
    return <NavList {...args} value={value} onChange={setValue} />;
  },
};
