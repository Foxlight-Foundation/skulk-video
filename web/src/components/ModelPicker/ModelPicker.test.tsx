import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { ModelPicker } from './ModelPicker';

const models = [
  { id: 'h3', name: 'MiniMax H3', variant: 'resident', desc: 'video + audio · int8 · kite6', right: '~5 min', action: 'resident' as const },
  { id: 'wan', name: 'Wan 2.2', variant: 'I2V', desc: 'video only · place on kite5', right: 'place · 2 min', action: 'place' as const },
  { id: 'fp8', name: 'MiniMax H3', variant: 'fp8', desc: 'video + audio · no host fits', right: 'no host', action: 'none' as const },
];

describe('ModelPicker', () => {
  it('lists models with the chosen one on the amber rail and place actions in amber', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    renderWithTheme(<ModelPicker models={models} value="h3" onPick={onPick} />);
    expect(screen.getByRole('dialog', { name: 'Choose model' })).toBeInTheDocument();
    const chosen = screen.getByRole('button', { name: /resident/ });
    expect(chosen).toHaveAttribute('aria-pressed', 'true');
    expect(chosen).toHaveStyle({ borderLeftColor: theme.color.foxlight });
    expect(screen.getByText('place · 2 min')).toHaveStyle({ color: theme.color.foxlight });
    await user.click(screen.getByRole('button', { name: /Wan 2.2/ }));
    expect(onPick).toHaveBeenCalledWith('wan');
  });

  it('shows a model no host fits but never lets it be picked', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    renderWithTheme(<ModelPicker models={models} value="h3" onPick={onPick} />);
    const unrunnable = screen.getByRole('button', { name: /fp8/ });
    expect(unrunnable).toBeDisabled();
    await user.click(unrunnable);
    expect(onPick).not.toHaveBeenCalled();
  });
});
