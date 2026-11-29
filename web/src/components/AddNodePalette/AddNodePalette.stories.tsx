import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AddNodePalette } from './AddNodePalette';

const meta = {
  title: 'Nodes/AddNodePalette',
  component: AddNodePalette,
  args: {
    shortcut: 'TAB',
    onPick: fn(),
    items: [
      { id: 'sources', label: 'Sources', meta: 'media out', port: 'media' },
      { id: 'intent', label: 'Intent', meta: 'prompt out', port: 'prompt' },
      { id: 'guide', label: 'Guide', meta: 'prompt → prompt', port: 'prompt' },
      { id: 'model', label: 'Model', meta: '→ media', port: 'media' },
      { id: 'take', label: 'Take', meta: 'pick a render', port: 'media' },
      { id: 'note', label: 'Note', port: 'none' },
    ],
  },
} satisfies Meta<typeof AddNodePalette>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const NoShortcut: Story = { args: { shortcut: undefined } };
