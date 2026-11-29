import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { StepsControl } from './StepsControl';

describe('StepsControl', () => {
  it('fills the bar to the value and names the fast adapter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<StepsControl value={4} onChange={onChange} />);
    expect(screen.getByText('fastest · adapter')).toBeInTheDocument();
    const steps = screen.getAllByRole('radio');
    expect(steps).toHaveLength(8);
    expect(steps[3]).toBeChecked();
    expect(steps[3]?.closest('label')).toHaveStyle({ backgroundColor: theme.color.foxlight });
    expect(steps[4]?.closest('label')).toHaveStyle({ backgroundColor: theme.color.line.card });
    await user.click(screen.getByRole('radio', { name: '6 steps' }));
    expect(onChange).toHaveBeenCalledWith(6);
    steps[3]?.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith(5);
  });

  it('says full above the adapter range', () => {
    renderWithTheme(<StepsControl value={8} onChange={() => undefined} />);
    expect(screen.getByText('full')).toBeInTheDocument();
  });
});
