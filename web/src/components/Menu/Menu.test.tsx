import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Menu } from './Menu';
import type { MenuItem } from './Menu.types';

describe('Menu', () => {
  it('lists verbs as menu items, runs one on click, and reads the destructive one red', async () => {
    const user = userEvent.setup();
    const onDuplicate = vi.fn();
    renderWithTheme(
      <Menu
        aria-label="Node actions"
        items={[
          { label: 'Duplicate', shortcut: '⌘D', onSelect: onDuplicate },
          { label: 'Delete', shortcut: '⌫', tone: 'danger', onSelect: () => undefined, disabled: true },
        ]}
      />,
    );
    expect(screen.getByRole('menu', { name: 'Node actions' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(onDuplicate).toHaveBeenCalledTimes(1);
    const remove = screen.getByRole('menuitem', { name: 'Delete' });
    expect(remove).toHaveStyle({ color: theme.color.danger });
    expect(remove).toBeDisabled();
    expect(screen.getByText('⌘D')).toHaveStyle({ fontFamily: theme.font.mono });
  });

  it('keeps one Tab stop and moves focus with the arrows, skipping disabled items', async () => {
    const user = userEvent.setup();
    renderWithTheme(
      <Menu
        aria-label="Node actions"
        items={[
          { label: 'Run to here', onSelect: () => undefined },
          { label: 'Duplicate', onSelect: () => undefined, disabled: true },
          { label: 'Delete', tone: 'danger', onSelect: () => undefined },
        ]}
      />,
    );
    const run = screen.getByRole('menuitem', { name: 'Run to here' });
    const remove = screen.getByRole('menuitem', { name: 'Delete' });
    expect(run).toHaveAttribute('tabindex', '0');
    expect(remove).toHaveAttribute('tabindex', '-1');
    run.focus();
    await user.keyboard('{ArrowDown}');
    expect(remove).toHaveFocus();
    // The tab stop moved with the focus.
    expect(remove).toHaveAttribute('tabindex', '0');
    expect(run).toHaveAttribute('tabindex', '-1');
    await user.keyboard('{ArrowDown}');
    expect(run).toHaveFocus();
    await user.keyboard('{End}');
    expect(remove).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(run).toHaveFocus();
  });

  it('moves the tab stop to the first enabled item when the remembered one is disabled', () => {
    const run: MenuItem = { label: 'Run to here', onSelect: () => undefined };
    const remove: MenuItem = { label: 'Delete', tone: 'danger', onSelect: () => undefined };
    const { rerender } = renderWithTheme(<Menu aria-label="Node actions" items={[run, remove]} />);
    expect(screen.getByRole('menuitem', { name: 'Run to here' })).toHaveAttribute('tabindex', '0');
    rerender(<Menu aria-label="Node actions" items={[{ ...run, disabled: true }, remove]} />);
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute('tabindex', '0');
  });
});
