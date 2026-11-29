import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Toggle } from './Toggle';

describe('Toggle', () => {
  it('is a switch, amber when on, and flips on click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<Toggle data-testid="toggle" on label="Generate audio" onChange={onChange} />);
    const input = screen.getByRole('switch', { name: 'Generate audio' });
    expect(input).toBeChecked();
    expect(screen.getByTestId('toggle').querySelector('[data-track]')).toHaveStyle({ backgroundColor: theme.color.foxlight });
    await user.click(input);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('is quiet when off and inert when disabled', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<Toggle data-testid="toggle" on={false} disabled label="Generate audio" onChange={onChange} />);
    expect(screen.getByTestId('toggle').querySelector('[data-track]')).toHaveStyle({ backgroundColor: theme.color.line.control });
    expect(screen.getByRole('switch')).toBeDisabled();
    await user.click(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
  });
});
