import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { ActionPill } from './ActionPill';

describe('ActionPill', () => {
  it('is a mono outlined pill in starlight that acts on click', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<ActionPill onClick={onClick}>RESIDENT · EVICT</ActionPill>);
    const pill = screen.getByRole('button', { name: 'RESIDENT · EVICT' });
    expect(pill).toHaveStyle({ fontFamily: theme.font.mono, color: theme.color.starlight, borderRadius: theme.radius.pill });
    await user.click(pill);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('turns foxlight for the verb that changes the fleet and can be disabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<ActionPill tone="foxlight" disabled onClick={onClick}>PLACE · ~2 MIN</ActionPill>);
    const pill = screen.getByRole('button', { name: 'PLACE · ~2 MIN' });
    expect(pill).toHaveStyle({ color: theme.color.foxlight });
    expect(pill).toBeDisabled();
    await user.click(pill);
    expect(onClick).not.toHaveBeenCalled();
  });
});
