import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Crumbs } from './Crumbs';
import { MetaBadge } from '../MetaBadge';

const meta = {
  title: 'Navigation/Crumbs',
  component: Crumbs,
  args: {
    items: [
      { label: 'Renders', onClick: fn() },
      { label: 'Shot 01', onClick: fn() },
      { label: 'take 4' },
    ],
    badge: <MetaBadge>SUCCEEDED · 5 H AGO</MetaBadge>,
  },
} satisfies Meta<typeof Crumbs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RenderDetail: Story = {};
export const Graph: Story = {
  args: { items: [{ label: 'Shot 01', onClick: fn() }, { label: 'Graph' }], badge: <MetaBadge>5 NODES · 4 WIRES</MetaBadge> },
};
export const NoBadge: Story = { args: { badge: undefined } };
