import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../Button';
import { FleetStatus } from '../FleetStatus';
import { ModelChip } from '../ModelChip';
import { TopBar } from './TopBar';

const tabs = [
  { label: 'Compose', value: 'compose' },
  { label: 'Renders', value: 'renders' },
  { label: 'Library', value: 'library' },
  { label: 'Settings', value: 'settings' },
] as const;

const meta = {
  title: 'Navigation/TopBar',
  component: TopBar,
  args: { tabs, active: 'compose' },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof TopBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const Live = (args: Story['args']) => {
  const [active, setActive] = useState<string>(args?.active ?? 'compose');
  return (
    <TopBar
      {...args}
      tabs={tabs}
      active={active}
      onTab={setActive}
      right={
        <>
          <ModelChip name="MiniMax H3" abbr="H3" meta="int8 · kite6" onClick={() => undefined} />
          <FleetStatus state="rendering" queued={1} onClick={() => undefined} />
        </>
      }
    />
  );
};

export const WithPills: Story = { render: (args) => <Live {...args} /> };
export const WithNewRender: Story = { args: { action: <Button size="sm" variant="secondary">New render</Button> }, render: (args) => <Live {...args} /> };
export const WithCrumbs: Story = {
  args: {
    crumbs: (
      <>
        <span>Renders</span>
        <span>›</span>
        <span>Shot 01 · take 2</span>
      </>
    ),
    right: <FleetStatus state="ready" hosts={2} onClick={() => undefined} />,
  },
};
