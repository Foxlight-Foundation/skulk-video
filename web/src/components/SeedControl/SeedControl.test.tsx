import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { SeedControl } from './SeedControl';

describe('SeedControl', () => {
  it('shows the seed with an amber New and a Lock', async () => {
    const user = userEvent.setup();
    const onNew = vi.fn();
    const onLock = vi.fn();
    renderWithTheme(<SeedControl value={7} onNew={onNew} onLock={onLock} />);
    expect(screen.getByText('7')).toHaveStyle({ fontFamily: theme.font.mono });
    const fresh = screen.getByRole('button', { name: 'New seed' });
    expect(fresh).toHaveStyle({ color: theme.color.foxlight, borderColor: theme.color.line.live });
    await user.click(fresh);
    expect(onNew).toHaveBeenCalledTimes(1);
    const lock = screen.getByRole('button', { name: 'lock' });
    expect(lock).toHaveAttribute('aria-pressed', 'false');
    await user.click(lock);
    expect(onLock).toHaveBeenCalledTimes(1);
  });

  it('reads locked when locked', () => {
    renderWithTheme(<SeedControl value="auto" locked onNew={() => undefined} onLock={() => undefined} />);
    expect(screen.getByRole('button', { name: 'locked' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('this seed carries across takes')).toBeInTheDocument();
  });

  it('takes a typed seed, refuses one the engine cannot use, and returns to auto', async () => {
    const user = userEvent.setup();
    const onSet = vi.fn();
    const { rerender } = renderWithTheme(<SeedControl value="auto" onNew={() => undefined} onLock={() => undefined} onSet={onSet} />);
    const field = screen.getByRole('textbox', { name: 'Seed value' });
    expect(field).toHaveAttribute('placeholder', 'auto');
    expect(screen.queryByRole('button', { name: 'Automatic seed' })).toBeNull();
    await user.type(field, '42');
    expect(onSet).toHaveBeenLastCalledWith(42);
    rerender(<SeedControl value={42} onNew={() => undefined} onLock={() => undefined} onSet={onSet} />);
    await user.clear(field);
    await user.type(field, '-1');
    await user.tab();
    expect(screen.getByText(/Use a whole number from 0 to 4294967295, or blank for auto/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Automatic seed' }));
    expect(onSet).toHaveBeenLastCalledWith(null);
  });
});
