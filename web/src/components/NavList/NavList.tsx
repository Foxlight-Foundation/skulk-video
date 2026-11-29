import styled from 'styled-components';
import type { NavListProps } from './NavList.types';

const Root = styled.nav`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[1]};
`;

const Item = styled.button<{ $on: boolean }>`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: 8px 12px;
  border: 0;
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ $on, theme }) => ($on ? theme.color.surface.selected : 'transparent')};
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ $on, theme }) => ($on ? theme.font.weight.semibold : theme.font.weight.regular)};
  color: ${({ $on, theme }) => ($on ? theme.color.text.heading : theme.color.text.muted)};
  text-align: left;
  cursor: pointer;
  &:hover {
    background: ${({ $on, theme }) => ($on ? theme.color.surface.selected : theme.color.fill.hover)};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Count = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
`;

/** A column of sections or filters, one selected, with optional counts. */
export const NavList = <Value extends string>({ items, value, onChange, kind = 'sections', 'aria-label': ariaLabel, 'data-testid': testId }: NavListProps<Value>) => (
  <Root as={kind === 'filters' ? 'div' : 'nav'} role={kind === 'filters' ? 'group' : undefined} aria-label={ariaLabel} data-testid={testId}>
    {items.map((item) => (
      <Item
        key={item.value}
        type="button"
        $on={item.value === value}
        aria-current={kind === 'sections' && item.value === value ? 'page' : undefined}
        aria-pressed={kind === 'filters' ? item.value === value : undefined}
        onClick={() => {
          onChange(item.value);
        }}
      >
        <span>{item.label}</span>
        {/* The space is for the accessible name; the flex row never renders it. */}
        {item.count !== undefined && ' '}
        {item.count !== undefined && <Count>{item.count}</Count>}
      </Item>
    ))}
  </Root>
);
