import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Stack } from '../Stack';
import { Button } from './Button';

const meta = {
  title: 'Core/Button',
  component: Button,
  args: { children: 'Plan', onClick: fn() },
  argTypes: {
    variant: { control: 'radio', options: ['primary', 'secondary', 'ghost', 'danger'] },
    size: { control: 'radio', options: ['sm', 'md'] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { variant: 'primary', children: 'Render', shortcut: '⌘↵' } };
export const Secondary: Story = {};
export const Ghost: Story = { args: { variant: 'ghost', children: 'Same seed' } };
export const Danger: Story = { args: { variant: 'danger', children: 'Cancel' } };
export const Disabled: Story = { args: { disabled: true, children: 'Disabled' } };
export const Small: Story = { args: { size: 'sm', children: 'Edit in compose' } };

export const AllVariants: Story = {
  render: () => (
    <Stack direction="row" gap={4} align="center" wrap>
      <Button variant="primary" shortcut="⌘↵">
        Render
      </Button>
      <Button>Plan</Button>
      <Button variant="ghost">Same seed</Button>
      <Button variant="danger">Cancel</Button>
      <Button disabled>Disabled</Button>
      <Button size="sm">sm</Button>
      <Button size="sm" variant="primary">
        Render again
      </Button>
    </Stack>
  ),
};
