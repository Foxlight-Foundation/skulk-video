import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Port } from './Port';

describe('Port', () => {
  it('is coloured by type and placed on the requested edge', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<Port type="prompt" side="right" top={44} label="prompt" onClick={onClick} />);
    const port = screen.getByRole('button', { name: 'prompt' });
    expect(port).toHaveStyle({ backgroundColor: theme.color.port.prompt, top: '44px', right: '-6px' });
    await user.click(port);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is inert without a handler', () => {
    renderWithTheme(<Port top={10} />);
    expect(screen.getByRole('button', { name: 'media port' })).toBeDisabled();
  });
});
