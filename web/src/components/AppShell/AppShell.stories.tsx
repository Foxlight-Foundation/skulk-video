import type { Meta, StoryObj } from '@storybook/react-vite';
import { AppShell } from './AppShell';
import { LegalFooter } from '../LegalFooter';
import { TopBar } from '../TopBar';
import { Beneath } from '../../stories/helpers';

const meta = {
  title: 'Shell/AppShell',
  component: AppShell,
  args: {
    bar: <TopBar tabs={[{ label: 'Compose', value: 'compose' }, { label: 'Renders', value: 'renders' }]} active="compose" onTab={() => undefined} />,
    footer: <LegalFooter />,
    children: <Beneath>The page body goes here.</Beneath>,
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithGlow: Story = {};
export const NoGlow: Story = { args: { glow: false, footer: undefined } };
export const BareBody: Story = { args: { bar: undefined, footer: undefined } };
