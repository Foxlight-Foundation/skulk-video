import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { SettingRow } from './SettingRow';
import { Toggle } from '../Toggle';
import { Stack } from '../Stack';
import { Stage } from '../../stories/helpers';

const meta = {
  title: 'Forms/SettingRow',
  component: SettingRow,
  args: {
    label: 'Keep model resident between renders',
    description: 'Faster takes; holds VRAM on the host.',
    control: <Toggle on onChange={() => undefined} label="Keep resident" />,
  },
  decorators: [(Story) => <Stage $width="560px">{Story()}</Stage>],
} satisfies Meta<typeof SettingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithToggle: Story = {
  render: (args) => {
    const [on, setOn] = useState(true);
    return <SettingRow {...args} control={<Toggle on={on} onChange={setOn} label="Keep resident" />} />;
  },
};
export const NoDescription: Story = { args: { label: 'Guide model', description: undefined, control: <span>unsloth/Qwen3.6-35B-A3B</span> } };
export const Behaviour: Story = {
  render: () => {
    const [resident, setResident] = useState(true);
    const [auto, setAuto] = useState(false);
    return (
      <Stack gap={1}>
        <SettingRow label="Keep model resident between renders" description="Faster takes; holds VRAM on the host." control={<Toggle on={resident} onChange={setResident} label="Keep resident" />} />
        <SettingRow label="Auto-place on the emptiest host" description="When the default host is busy, queue elsewhere." control={<Toggle on={auto} onChange={setAuto} label="Auto-place" />} />
      </Stack>
    );
  },
};
