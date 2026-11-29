import type { Meta, StoryObj } from '@storybook/react-vite';
import { Stage } from '../../stories/helpers';
import { SkulkMark } from './SkulkMark';

const meta = {
  title: 'Core/SkulkMark',
  component: SkulkMark,
  decorators: [
    (Story) => (
      <Stage>
        <Story />
      </Stage>
    ),
  ],
} satisfies Meta<typeof SkulkMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** In the header, at the size the top bar uses. */
export const Default: Story = {};

/** The mark takes the colour around it, so it sits in any surface. */
export const Large: Story = { args: { size: 96 } };

/** Named, for the one place it stands for the product rather than decorating it. */
export const Named: Story = { args: { size: 48, title: 'Skulk Video Studio' } };
