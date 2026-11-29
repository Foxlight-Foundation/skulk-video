import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { TryCard } from './TryCard';

describe('TryCard', () => {
  it('offers one shot with its eyebrow and picks it on click', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    renderWithTheme(<TryCard title="A fox crossing fresh snow at dawn" body="one slow push-in, no music" onPick={onPick} />);
    const card = screen.getByRole('button', { name: /A fox crossing fresh snow at dawn/ });
    expect(screen.getByText('TRY')).toHaveStyle({ fontFamily: theme.font.mono, textTransform: 'uppercase' });
    expect(screen.getByText('one slow push-in, no music')).toHaveStyle({ color: theme.color.text.muted });
    await user.click(card);
    expect(onPick).toHaveBeenCalledTimes(1);
  });
});
