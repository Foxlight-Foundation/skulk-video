import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { TakesControl } from './TakesControl';

describe('TakesControl', () => {
  it('steps the count within one and the maximum and names a sweep', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = renderWithTheme(<TakesControl value={1} onChange={onChange} max={3} />);
    expect(screen.getByRole('group', { name: 'Takes' })).toHaveTextContent('×1');
    expect(screen.getByRole('button', { name: 'Fewer takes' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'More takes' }));
    expect(onChange).toHaveBeenCalledWith(2);
    rerender(<TakesControl value={3} onChange={onChange} max={3} />);
    expect(screen.getByText('seed sweep')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More takes' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Fewer takes' }));
    expect(onChange).toHaveBeenCalledWith(2);
  });
});
