import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { ModelChip } from './ModelChip';

describe('ModelChip', () => {
  it('names the model with its badge and placement and opens the model settings', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<ModelChip name="MiniMax H3" abbr="H3" meta="int8 · kite6" onClick={onClick} />);
    const chip = screen.getByRole('button', { name: /MiniMax H3/ });
    // It leads to Settings, not to a menu, so it promises none.
    expect(chip).not.toHaveAttribute('aria-haspopup');
    expect(chip).toHaveAttribute('title', 'Model settings');
    expect(screen.getByText('int8 · kite6')).toHaveStyle({ fontFamily: theme.font.mono });
    await user.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
