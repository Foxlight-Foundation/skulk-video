import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { FleetPopover } from './FleetPopover';

const hosts = [
  { name: 'kite6', backend: 'comfy-cuda', resident: 'MiniMax H3 int8', vram: '18.2/24 GB', job: 'SHOT 01' },
  { name: 'kite5', backend: 'comfy-rocm', vram: '0/32 GB' },
  { name: 'kite4', backend: 'comfy-rocm', vram: '0/128 GB', offline: true },
];

describe('FleetPopover', () => {
  it('lists hosts with their state and offers to place on an idle one', async () => {
    const user = userEvent.setup();
    const onPlace = vi.fn();
    renderWithTheme(<FleetPopover hosts={hosts} onPlace={onPlace} />);
    expect(screen.getByRole('dialog', { name: 'Fleet' })).toHaveTextContent('3 hosts · 1 rendering');
    expect(screen.getByText('SHOT 01')).toHaveStyle({ color: theme.color.foxlight });
    expect(screen.getByText('MiniMax H3 int8 resident · 18.2/24 GB')).toBeInTheDocument();
    expect(screen.getByText('nothing placed · 0/32 GB')).toBeInTheDocument();
    expect(screen.getByText('offline')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Place MiniMax H3' });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0] as HTMLElement);
    expect(onPlace).toHaveBeenCalledWith(hosts[1]);
  });

  it('offers no placement on an idle host that already holds a model', () => {
    renderWithTheme(
      <FleetPopover hosts={[{ name: 'kite6', backend: 'comfy-cuda', resident: 'MiniMax H3 int8', vram: '18.2/24 GB' }]} onPlace={() => undefined} />,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('MiniMax H3 int8 resident · 18.2/24 GB')).toBeInTheDocument();
  });

  it('reports a host that dropped mid-render as offline, not rendering', () => {
    renderWithTheme(
      <FleetPopover
        hosts={[hosts[0] as (typeof hosts)[number], { name: 'kite3', backend: 'mlx_serve-metal', vram: '0/24 GB', job: 'SHOT 02', offline: true }]}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Fleet' })).toHaveTextContent('2 hosts · 1 rendering');
    expect(screen.queryByText('SHOT 02')).toBeNull();
    expect(screen.getByText('offline')).toBeInTheDocument();
  });
});
