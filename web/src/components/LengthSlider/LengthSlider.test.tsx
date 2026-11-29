import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { frameCount } from './frames';
import { LengthSlider } from './LengthSlider';

describe('LengthSlider', () => {
  it('derives the frame count on the model grid, as the plan does', () => {
    expect(frameCount(4, 24)).toBe(107);
    expect(frameCount(6, 24)).toBe(158);
    expect(frameCount(4, 24, { multiple: 1, offset: 0 })).toBe(96);
  });

  it('shows the seconds and frames and reports a change', () => {
    const onChange = vi.fn();
    renderWithTheme(<LengthSlider value={6} onChange={onChange} />);
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByText('s · 158 fr')).toBeInTheDocument();
    const range = screen.getByRole('slider', { name: 'Length in seconds' });
    expect(range).toHaveAttribute('min', '4');
    expect(range).toHaveAttribute('max', '15');
    fireEvent.change(range, { target: { value: '9' } });
    expect(onChange).toHaveBeenCalledWith(9);
  });

  it('clamps a value outside the bounds', () => {
    renderWithTheme(<LengthSlider value={40} onChange={() => undefined} />);
    expect(screen.getByRole('slider')).toHaveValue('15');
  });
});
