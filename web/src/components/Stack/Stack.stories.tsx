import type { Meta, StoryObj } from '@storybook/react-vite';
import styled from 'styled-components';
import { Stack } from './Stack';

const Block = styled.div`
  padding: ${({ theme }) => theme.space[3]} ${({ theme }) => theme.space[7]};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  border-radius: ${({ theme }) => theme.radius.xl};
`;

const meta = {
  title: 'Layout/Stack',
  component: Stack,
  args: {
    children: [<Block key="a">one</Block>, <Block key="b">two</Block>, <Block key="c">three</Block>],
  },
} satisfies Meta<typeof Stack>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Column: Story = {};

export const Row: Story = { args: { direction: 'row', gap: 4 } };

export const RowCentered: Story = {
  args: { direction: 'row', align: 'center', justify: 'between', gap: 5 },
};

export const Wrapping: Story = {
  args: {
    direction: 'row',
    wrap: true,
    gap: 2,
    children: Array.from({ length: 12 }, (_, i) => <Block key={i}>item {i + 1}</Block>),
  },
};
