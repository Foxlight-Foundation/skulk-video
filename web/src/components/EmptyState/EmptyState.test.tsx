import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('is a solid quiet card with no action by default', () => {
    renderWithTheme(<EmptyState data-testid="empty" title="No renders today" body="Plan a shot to start." />);
    const empty = screen.getByTestId('empty');
    expect(empty).toHaveStyle({ borderStyle: 'solid', backgroundColor: theme.color.surface.card });
    expect(screen.getByText('Plan a shot to start.')).toHaveStyle({ color: theme.color.text.muted });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows no action without its handler', () => {
    renderWithTheme(<EmptyState title="No references yet" action="Browse library" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is dashed and unfilled as a drop target, with its one action', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    renderWithTheme(<EmptyState data-testid="empty" dashed title="No references yet" action="Browse library" onAction={onAction} />);
    expect(screen.getByTestId('empty')).toHaveStyle({ borderStyle: 'dashed', backgroundColor: 'rgba(0, 0, 0, 0)' });
    await user.click(screen.getByRole('button', { name: 'Browse library' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
