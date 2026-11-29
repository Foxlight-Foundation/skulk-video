import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Stack } from '../Stack';
import { Toast } from './Toast';

const meta = {
  title: 'Feedback/Toast',
  component: Toast,
  args: { title: 'Shot 01 · take 2 finished', body: '4.46 s · 2 min 01 on kite6', action: 'Open', onAction: fn() },
  argTypes: { tone: { control: 'radio', options: ['info', 'live', 'danger'] } },
} satisfies Meta<typeof Toast>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Live: Story = { args: { tone: 'live' } };
export const Info: Story = { args: { title: 'Plan ready', body: 'kite6 · H3 · 4 steps', action: undefined } };
export const Danger: Story = { args: { tone: 'danger', title: 'Render failed', body: 'oom on kite6', action: 'Retry' } };
/** Every notice on the page can be closed; a refusal stays until it is. */
export const Closable: Story = { args: { tone: 'danger', title: 'render refused', body: 'the model is not placed', action: undefined, onDismiss: fn() } };

export const Tones: Story = {
  render: (args) => (
    <Stack gap={4}>
      <Toast tone="live" title="Shot 01 · take 2 finished" body="4.46 s · 2 min 01 on kite6" action="Open" onAction={args.onAction} />
      <Toast title="Plan ready" body="kite6 · H3 · 4 steps" />
      <Toast tone="danger" title="Render failed" body="oom on kite6" action="Retry" onAction={args.onAction} />
    </Stack>
  ),
};
