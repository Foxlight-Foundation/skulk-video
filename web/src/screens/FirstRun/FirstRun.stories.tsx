import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FirstRun } from './FirstRun';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Screens/FirstRun',
  component: FirstRun,
  args: { onPick: fn(), onWrite: fn(), fleetTitle: 'Fleet ready', fleetSummary: 'kite6 · MiniMax H3 int8 resident · kite5 idle', onFleetDetails: fn(), renderHost: 'kite6' },
  decorators: [(Story) => <Stage $width="1280px">{Story()}</Stage>],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof FirstRun>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};
export const FleetOffline: Story = { args: { fleetState: 'offline', fleetTitle: 'Skulk API unreachable', fleetSummary: 'check the node the studio is installed beside', renderHost: undefined } };
