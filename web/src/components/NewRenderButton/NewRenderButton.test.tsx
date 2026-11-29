import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { ARMED_MS } from '../DeleteTake';
import { NewRenderButton } from './NewRenderButton';

describe('NewRenderButton', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at once when the draft holds nothing', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    renderWithTheme(<NewRenderButton hasWork={() => false} onStart={onStart} />);
    await user.click(screen.getByRole('button', { name: 'New render' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('asks once before discarding a draft: the first press arms, the second starts over', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    renderWithTheme(<NewRenderButton hasWork={() => true} onStart={onStart} />);
    await user.click(screen.getByRole('button', { name: 'New render' }));
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Discard this draft and start a new render' })).toHaveTextContent('Discard draft?');
    await user.click(screen.getByRole('button', { name: 'Discard this draft and start a new render' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'New render' })).toBeInTheDocument();
  });

  it('disarms by itself, on Escape, and when focus leaves', () => {
    vi.useFakeTimers();
    const onStart = vi.fn();
    renderWithTheme(<NewRenderButton hasWork={() => true} onStart={onStart} />);
    const button = screen.getByRole('button', { name: 'New render' });
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(ARMED_MS + 1);
    });
    expect(screen.getByRole('button', { name: 'New render' })).toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'New render' })).toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.blur(button);
    expect(screen.getByRole('button', { name: 'New render' })).toBeInTheDocument();
    expect(onStart).not.toHaveBeenCalled();
  });
});
