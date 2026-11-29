import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageHeader } from './PageHeader';
import { Button } from '../Button';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Core/PageHeader',
  component: PageHeader,
  args: { title: 'Renders', meta: '14 takes · 3 shots · 41 min on fleet' },
  decorators: [(Story) => <Stage $width="900px">{Story()}</Stage>],
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithMeta: Story = {};
export const WithSubtitle: Story = {
  args: { title: 'Models', meta: undefined, subtitle: 'Which weights live on which host. Skulk fetches only what you place.' },
};
export const WithActions: Story = {
  args: { title: 'Library', meta: undefined, actions: <Button variant="secondary">+ Add</Button> },
};
