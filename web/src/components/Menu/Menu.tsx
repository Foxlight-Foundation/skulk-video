import { useRef, useState, type KeyboardEvent } from 'react';
import styled from 'styled-components';
import { menuIndex, moveMenuFocus } from './keys';
import type { MenuProps } from './Menu.types';

const Root = styled.div`
  width: 180px;
  padding: 4px;
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.strong};
  box-shadow: ${({ theme }) => theme.shadow.pop};
  font-family: ${({ theme }) => theme.font.sans};
`;

const Item = styled.button<{ $danger: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[4]};
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: ${({ theme }) => theme.radius.md};
  background: transparent;
  font-family: inherit;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  text-align: left;
  color: ${({ $danger, theme }) => ($danger ? theme.color.danger : theme.color.text.heading)};
  cursor: pointer;
  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Shortcut = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
`;

/**
 * A raised list of verbs with their shortcuts; the destructive one reads red.
 * One Tab stop, arrows between the items, as the menu role promises.
 */
export const Menu = ({ items, 'aria-label': ariaLabel, 'data-testid': testId }: MenuProps) => {
  const root = useRef<HTMLDivElement>(null);
  // The one tab stop travels with focus, whether the arrows or the pointer moved it.
  const [active, setActive] = useState(() => items.findIndex((item) => item.disabled !== true));
  // The stop is derived each render: when the remembered item is gone or
  // disabled, the first enabled item takes it, so the menu always has one.
  const stop = items[active]?.disabled === false || (items[active] !== undefined && items[active].disabled === undefined) ? active : items.findIndex((item) => item.disabled !== true);
  return (
    <Root
      ref={root}
      role="menu"
      aria-label={ariaLabel}
      data-testid={testId}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (root.current !== null) {
          const index = menuIndex(moveMenuFocus(root.current, event));
          if (index !== null) {
            setActive(index);
          }
        }
      }}
    >
      {items.map((item, index) => (
        <Item
          key={item.label}
          type="button"
          role="menuitem"
          data-index={index}
          tabIndex={index === stop ? 0 : -1}
          $danger={item.tone === 'danger'}
          disabled={item.disabled === true}
          onClick={item.onSelect}
          onFocus={() => {
            setActive(index);
          }}
        >
          <span>{item.label}</span>
          {item.shortcut !== undefined && <Shortcut aria-hidden>{item.shortcut}</Shortcut>}
        </Item>
      ))}
    </Root>
  );
};
