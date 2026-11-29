import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Menu } from './Menu';

const meta = {
  title: 'Nodes/Menu',
  component: Menu,
  args: {
    'aria-label': 'Node actions',
    items: [
      { label: 'Run to here', shortcut: '⌘↵', onSelect: fn() },
      { label: 'Duplicate', shortcut: '⌘D', onSelect: fn() },
      { label: 'Collapse', onSelect: fn() },
      { label: 'Disconnect all', onSelect: fn() },
      { label: 'Delete', shortcut: '⌫', tone: 'danger', onSelect: fn() },
    ],
  },
} satisfies Meta<typeof Menu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NodeContext: Story = {};
export const WithDisabled: Story = {
  args: {
    items: [
      { label: 'Run to here', shortcut: '⌘↵', onSelect: fn(), disabled: true },
      { label: 'Delete', shortcut: '⌫', tone: 'danger', onSelect: fn() },
    ],
  },
};
