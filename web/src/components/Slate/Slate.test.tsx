import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Slate, SlateField } from './Slate';

describe('Slate', () => {
  it('lays out mono read-outs and opens an editor on click', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(
      <Slate data-testid="slate">
        <SlateField label="seed" value="7" accent="⟳" onClick={onClick} />
      </Slate>,
    );
    expect(screen.getByTestId('slate')).toHaveStyle({ display: 'flex' });
    const field = screen.getByRole('button', { name: /seed/ });
    expect(field).toHaveStyle({ fontFamily: theme.font.mono });
    expect(screen.getByText('⟳')).toHaveStyle({ color: theme.color.foxlight });
    await user.click(field);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is inert without an editor', () => {
    renderWithTheme(
      <Slate>
        <SlateField label="host" value="kite6" />
      </Slate>,
    );
    expect(screen.getByRole('button', { name: /host/ })).toBeDisabled();
  });
});
