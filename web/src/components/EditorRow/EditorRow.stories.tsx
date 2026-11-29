import type { Meta, StoryObj } from '@storybook/react-vite';
import { EditorRow } from './EditorRow';

const meta = {
  title: 'Compose/EditorRow',
  component: EditorRow,
  args: { label: 'Strength', children: <span>0.6 · card 1</span> },
} satisfies Meta<typeof EditorRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
