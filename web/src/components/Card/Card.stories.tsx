import type { Meta, StoryObj } from '@storybook/react-vite';
import { Stack } from '../Stack';
import { Card } from './Card';

const meta = {
  title: 'Core/Card',
  component: Card,
  args: { children: 'A shot, planned against the fleet.' },
  argTypes: { radius: { control: 'radio', options: ['card', 'hero', 'xl'] } },
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Live: Story = { args: { live: true, children: 'Rendering on kite6 · sampling' } };
export const Raised: Story = { args: { raised: true, children: 'A popover surface.' } };
export const Hero: Story = { args: { radius: 'hero', padding: '28px', children: 'Hero card, 20px radius.' } };
export const Control: Story = { args: { radius: 'xl', padding: '12px 14px', children: 'Control card, 12px radius.' } };

export const Surfaces: Story = {
  render: () => (
    <Stack direction="row" gap={12} align="start" wrap>
      <Card>Default</Card>
      <Card live padding="18px 22px">
        Live: amber rail and border
      </Card>
      <Card raised>Raised popover</Card>
      <Card radius="hero" padding="28px">
        Hero
      </Card>
    </Stack>
  ),
};
