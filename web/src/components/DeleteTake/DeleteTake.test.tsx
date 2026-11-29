import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { ARMED_MS, DeleteTake } from './DeleteTake';

describe('DeleteTake', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks once: the first press arms, the second deletes', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    renderWithTheme(<DeleteTake title="take · seed 7" onDelete={onDelete} />);
    await user.click(screen.getByRole('button', { name: 'Delete take · seed 7' }));
    expect(onDelete).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete take · seed 7 for good' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('disarms by itself, on Escape, and when focus leaves', () => {
    vi.useFakeTimers();
    const onDelete = vi.fn();
    renderWithTheme(<DeleteTake title="take" onDelete={onDelete} />);
    const button = screen.getByRole('button', { name: 'Delete take' });
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Delete take for good' })).toBeInTheDocument();
    // Left alone, it goes back to asking.
    act(() => {
      vi.advanceTimersByTime(ARMED_MS + 1);
    });
    expect(screen.getByRole('button', { name: 'Delete take' })).toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Delete take' })).toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.blur(button);
    expect(screen.getByRole('button', { name: 'Delete take' })).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('is an icon that arms into a pill when compact', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    renderWithTheme(<DeleteTake compact title="take 3" onDelete={onDelete} />);
    const corner = screen.getByRole('button', { name: 'Delete take 3' });
    expect(corner).toHaveAttribute('aria-pressed', 'false');
    expect(corner).not.toHaveTextContent('for good');
    await user.click(corner);
    expect(screen.getByRole('button', { name: 'Delete take 3 for good' })).toHaveTextContent('Delete for good');
    await user.click(screen.getByRole('button', { name: 'Delete take 3 for good' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
