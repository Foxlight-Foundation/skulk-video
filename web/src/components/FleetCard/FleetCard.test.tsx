import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { FleetCard } from './FleetCard';

describe('FleetCard', () => {
  it('names the fleet state with a mono summary and opens the details', async () => {
    const user = userEvent.setup();
    const onDetails = vi.fn();
    renderWithTheme(<FleetCard data-testid="fleet" title="Fleet ready" summary="kite6 · MiniMax H3 int8 resident" onDetails={onDetails} />);
    expect(screen.getByTestId('fleet')).toHaveAttribute('data-state', 'ready');
    expect(screen.getByText('Fleet ready')).toHaveStyle({ fontWeight: theme.font.weight.semibold });
    expect(screen.getByText('kite6 · MiniMax H3 int8 resident')).toHaveStyle({ fontFamily: theme.font.mono });
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(onDetails).toHaveBeenCalledTimes(1);
  });

  it('has no details link without a handler', () => {
    renderWithTheme(<FleetCard state="offline" title="Skulk API unreachable" summary="check the node" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
