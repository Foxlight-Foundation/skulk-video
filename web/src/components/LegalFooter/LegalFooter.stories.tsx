import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { LegalFooter } from './LegalFooter';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Shell/LegalFooter',
  component: LegalFooter,
  args: { onLicense: fn() },
  decorators: [(Story) => <Stage $height="60px" $relative>{Story()}</Stage>],
} satisfies Meta<typeof LegalFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Static: Story = { render: () => <LegalFooter /> };

/** An LTX shot names both licenses, each opening its own notice. */
export const BothLicenses: Story = { args: { modelName: 'LTX-2.5', onNotice: fn() } };
