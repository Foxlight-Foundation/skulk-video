import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { SkulkMark } from './SkulkMark';

describe('SkulkMark', () => {
  it('is decorative without a name and takes the colour around it', () => {
    renderWithTheme(<SkulkMark data-testid="mark" />);
    const mark = screen.getByTestId('mark');
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(mark).toHaveAttribute('fill', 'currentColor');
    expect(mark).toHaveAttribute('width', '18');
    expect(mark.querySelectorAll('path')).toHaveLength(4);
  });

  it('is an image with a name when it is given one, and scales', () => {
    renderWithTheme(<SkulkMark size={48} title="Skulk Video Studio" />);
    const mark = screen.getByRole('img', { name: 'Skulk Video Studio' });
    expect(mark).not.toHaveAttribute('aria-hidden');
    expect(mark).toHaveAttribute('width', '48');
  });

  it('wears a class so a caller can colour it', () => {
    renderWithTheme(<SkulkMark className="tinted" data-testid="mark" />);
    expect(screen.getByTestId('mark')).toHaveClass('tinted');
  });
});
