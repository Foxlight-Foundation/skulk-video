import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { fleetLabel } from './label';
import { FleetStatus } from './FleetStatus';

describe('FleetStatus', () => {
  it('words the fleet state', () => {
    expect(fleetLabel('ready', 0, 2)).toBe('ready · 2 hosts idle');
    expect(fleetLabel('rendering', 1, 2)).toBe('rendering · 1 queued');
    expect(fleetLabel('rendering', 0, 2)).toBe('rendering');
    expect(fleetLabel('offline', 0, 0)).toBe('fleet offline');
    expect(fleetLabel('ready', 0, 1, 'kite6')).toBe('ready · kite6 idle');
    expect(fleetLabel('checking', 0, 0)).toBe('checking the fleet');
    expect(fleetLabel('not-ready', 0, 0)).toBe('not ready');
  });

  it('is amber and live while rendering, and opens the popover', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<FleetStatus state="rendering" queued={1} onClick={onClick} />);
    const status = screen.getByRole('button', { name: 'rendering · 1 queued' });
    expect(status).toHaveStyle({ color: theme.color.foxlight, backgroundColor: theme.color.fill.live });
    await user.click(status);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is red when offline', () => {
    renderWithTheme(<FleetStatus state="offline" onClick={() => undefined} />);
    expect(screen.getByRole('button', { name: 'fleet offline' })).toHaveStyle({ color: theme.color.danger });
  });
});
