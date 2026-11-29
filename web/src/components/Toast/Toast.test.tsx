import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Toast } from './Toast';

describe('Toast', () => {
  it('is a status with a starlight dot, title and body by default', () => {
    renderWithTheme(<Toast title="Plan ready" body="kite6 · H3" />);
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Plan ready');
    expect(screen.getByText('kite6 · H3')).toHaveStyle({ color: theme.color.text.muted });
    expect(toast.querySelector('span')).toHaveStyle({ backgroundColor: theme.color.starlight });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows no action without its handler', () => {
    renderWithTheme(<Toast title="Finished" action="Open" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('takes the live tone and runs its one action', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    renderWithTheme(<Toast tone="live" title="Finished" action="Open" onAction={onAction} />);
    expect(screen.getByRole('status').querySelector('span')).toHaveStyle({ backgroundColor: theme.color.foxlight });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('announces a refusal as an alert and closes from its close control', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    renderWithTheme(<Toast tone="danger" title="render refused" body="the model is not placed" onDismiss={onDismiss} />);
    expect(screen.getByRole('alert')).toHaveTextContent('render refused');
    await user.click(screen.getByRole('button', { name: 'Close: render refused' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
