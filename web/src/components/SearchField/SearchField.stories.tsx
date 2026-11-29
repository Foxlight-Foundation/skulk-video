import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { SearchField } from './SearchField';

const meta = {
  title: 'Forms/SearchField',
  component: SearchField,
  args: { value: '', onChange: () => undefined, placeholder: 'Search assets', shortcut: '⌘F' },
} satisfies Meta<typeof SearchField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  render: (args) => {
    const [value, setValue] = useState('');
    return <SearchField {...args} value={value} onChange={setValue} />;
  },
};
export const WithText: Story = {
  render: (args) => {
    const [value, setValue] = useState('dawn');
    return <SearchField {...args} value={value} onChange={setValue} />;
  },
};
export const NoShortcut: Story = { args: { shortcut: undefined } };
