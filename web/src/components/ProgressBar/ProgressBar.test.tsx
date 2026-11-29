import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { ProgressBar } from './ProgressBar';

describe('ProgressBar', () => {
  it('fills the track to the value on the progress gradient', () => {
    const { getByRole } = renderWithTheme(<ProgressBar value={30} aria-label="Rendering" />);
    const bar = getByRole('progressbar', { name: 'Rendering' });
    expect(bar).toHaveAttribute('aria-valuenow', '30');
    expect(bar).toHaveStyle({ height: '4px', backgroundColor: theme.color.line.card });
    expect(bar.querySelector('[data-fill]')).toHaveStyle({ width: '30%' });
  });

  it('clamps the value into 0 to 100', () => {
    const { getByRole, rerender } = renderWithTheme(<ProgressBar value={140} />);
    expect(getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    rerender(<ProgressBar value={-5} />);
    expect(getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  it('sweeps with no value while indeterminate, at the requested height', () => {
    const { getByRole } = renderWithTheme(<ProgressBar indeterminate height={3} />);
    const bar = getByRole('progressbar');
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveStyle({ height: '3px' });
    expect(bar.querySelector('[data-sweep]')).not.toBeNull();
    expect(bar.querySelector('[data-fill]')).toBeNull();
  });
});
