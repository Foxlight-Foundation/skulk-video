import type { Meta, StoryObj } from '@storybook/react-vite';
import { SectionLabel } from './SectionLabel';

const meta = {
  title: 'Core/SectionLabel',
  component: SectionLabel,
  args: { children: 'Shot 01 · Untitled' },
} satisfies Meta<typeof SectionLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithRight: Story = { args: { children: 'Renders · today', right: 'ALL 14' } };
export const AsHeading: Story = { args: { as: 'h2', children: 'Fleet readiness' } };
