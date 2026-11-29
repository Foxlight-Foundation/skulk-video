import type { KeyboardEvent } from 'react';

const ITEMS = '[role="menuitem"]:not(:disabled)';

/** The enabled items of a menu, in order. */
export const menuItems = (menu: HTMLElement): HTMLElement[] => Array.from(menu.querySelectorAll<HTMLElement>(ITEMS));

/**
 * The menu keyboard pattern the role promises: ArrowDown and ArrowUp move
 * focus among the enabled items and wrap, Home and End go to the ends.
 * Returns the item now focused, or null when the key was not one of those.
 * The caller makes that item the one tab stop so Shift+Tab leaves the menu
 * from wherever focus is.
 */
export const moveMenuFocus = (menu: HTMLElement, event: KeyboardEvent<HTMLElement>): HTMLElement | null => {
  const items = menuItems(menu);
  if (items.length === 0) {
    return null;
  }
  const current = items.findIndex((item) => item === document.activeElement);
  let next: number;
  switch (event.key) {
    case 'ArrowDown':
      next = current === -1 ? 0 : (current + 1) % items.length;
      break;
    case 'ArrowUp':
      next = current <= 0 ? items.length - 1 : current - 1;
      break;
    case 'Home':
      next = 0;
      break;
    case 'End':
      next = items.length - 1;
      break;
    default:
      return null;
  }
  event.preventDefault();
  const target = items[next] ?? null;
  target?.focus();
  return target;
};

/** The position of a focused item among its menu's children, from its data-index. */
export const menuIndex = (item: HTMLElement | null): number | null => {
  const raw = item?.dataset['index'];
  return raw === undefined ? null : Number(raw);
};
