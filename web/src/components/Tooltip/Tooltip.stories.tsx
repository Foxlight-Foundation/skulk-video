import type { Meta, StoryObj } from '@storybook/react-vite';
import { Tooltip } from './Tooltip';

const meta = {
  title: 'Feedback/Tooltip',
  component: Tooltip,
  args: { children: 'Render this take', shortcut: '⌘↵' },
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithShortcut: Story = {};
export const LabelOnly: Story = { args: { children: 'Open in ComfyUI', shortcut: undefined } };
