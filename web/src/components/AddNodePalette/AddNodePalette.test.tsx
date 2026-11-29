import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { AddNodePalette } from './AddNodePalette';

describe('AddNodePalette', () => {
  it('lists node kinds with their port swatch and picks one by id', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    renderWithTheme(
      <AddNodePalette
        shortcut="TAB"
        onPick={onPick}
        items={[
          { id: 'intent', label: 'Intent', meta: 'prompt out', port: 'prompt' },
          { id: 'note', label: 'Note', port: 'none' },
        ]}
      />,
    );
    expect(screen.getByRole('menu', { name: 'Add node' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Intent prompt out' }));
    expect(onPick).toHaveBeenCalledWith('intent');
    expect(screen.getByText('prompt out')).toHaveStyle({ fontFamily: theme.font.mono });
    expect(screen.getByRole('menuitem', { name: 'Note' })).toBeInTheDocument();
  });

  it('keeps one Tab stop and moves between kinds with the arrows', async () => {
    const user = userEvent.setup();
    renderWithTheme(
      <AddNodePalette
        onPick={() => undefined}
        items={[
          { id: 'sources', label: 'Sources', port: 'media' },
          { id: 'note', label: 'Note', port: 'none' },
        ]}
      />,
    );
    const sources = screen.getByRole('menuitem', { name: 'Sources' });
    const note = screen.getByRole('menuitem', { name: 'Note' });
    expect(sources).toHaveAttribute('tabindex', '0');
    expect(note).toHaveAttribute('tabindex', '-1');
    sources.focus();
    await user.keyboard('{ArrowDown}');
    expect(note).toHaveFocus();
    expect(note).toHaveAttribute('tabindex', '0');
    expect(sources).toHaveAttribute('tabindex', '-1');
    await user.keyboard('{Home}');
    expect(sources).toHaveFocus();
  });

  it('keeps a tab stop when the list shrinks under the remembered index', async () => {
    const user = userEvent.setup();
    const items = [
      { id: 'sources', label: 'Sources', port: 'media' as const },
      { id: 'note', label: 'Note', port: 'none' as const },
    ];
    const { rerender } = renderWithTheme(<AddNodePalette onPick={() => undefined} items={items} />);
    screen.getByRole('menuitem', { name: 'Sources' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Note' })).toHaveAttribute('tabindex', '0');
    rerender(<AddNodePalette onPick={() => undefined} items={[items[0] as (typeof items)[number]]} />);
    expect(screen.getByRole('menuitem', { name: 'Sources' })).toHaveAttribute('tabindex', '0');
  });
});
