import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { TakeRow } from './TakeRow';

describe('TakeRow', () => {
  it('is a pressable row that reads selected and starred', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<TakeRow data-testid="row" label="take 4" meta="seed 7 · 4.46 s" selected starred onClick={onClick} />);
    const row = screen.getByRole('button', { name: /take 4/ });
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(row).toHaveStyle({ backgroundColor: theme.color.surface.raised });
    expect(screen.getByText('★ best')).toHaveStyle({ color: theme.color.foxlight });
    await user.click(row);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('deletes beside the row, asked once, and not while running', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderWithTheme(<TakeRow label="take 4" onClick={vi.fn()} onDelete={onDelete} />);
    // The row stays one button; the delete is its own, beside it.
    expect(screen.getByRole('button', { name: 'take 4' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete take 4' }));
    await user.click(screen.getByRole('button', { name: 'Delete take 4 for good' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    rerender(<TakeRow label="take 5" status="running" onDelete={onDelete} />);
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });

  it('shows running and failed states and is inert without a handler', () => {
    const { rerender } = renderWithTheme(<TakeRow data-testid="row" label="take 5" status="running" />);
    expect(screen.getByText('running')).toBeInTheDocument();
    expect(screen.getByTestId('row')).toBeDisabled();
    rerender(<TakeRow data-testid="row" label="take 1" status="failed" />);
    expect(screen.getByText('failed')).toHaveStyle({ color: theme.color.danger });
    expect(screen.getByTestId('row')).toHaveStyle({ borderColor: theme.color.line.danger });
  });
});
