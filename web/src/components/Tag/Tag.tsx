import styled from 'styled-components';
import type { TagProps, TagTone } from './Tag.types';

const Root = styled.span<{ $tone: TagTone }>`
  display: inline-block;
  padding: 3px 8px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.fill.hover};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ $tone, theme }) =>
    $tone === 'star' ? theme.color.starlight : $tone === 'live' ? theme.color.foxlight : theme.color.text.label};
`;

/** Small mono tag for types and counts: IMG, AUD, H3, 5 NODES · 4 WIRES. */
export const Tag = ({ tone = 'muted', children, 'data-testid': testId }: TagProps) => (
  <Root $tone={tone} data-testid={testId}>
    {children}
  </Root>
);
