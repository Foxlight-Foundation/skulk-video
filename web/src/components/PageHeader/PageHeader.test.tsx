import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { PageHeader } from './PageHeader';

describe('PageHeader', () => {
  it('sets the title at display size with mono facts and a subtitle', () => {
    renderWithTheme(<PageHeader title="Renders" meta="14 takes · 3 shots" subtitle="Everything rendered." actions={<button type="button">Act</button>} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Renders' })).toHaveStyle({ fontSize: theme.font.size.display });
    expect(screen.getByText('14 takes · 3 shots')).toHaveStyle({ fontFamily: theme.font.mono, color: theme.color.text.label });
    expect(screen.getByText('Everything rendered.')).toHaveStyle({ color: theme.color.text.muted });
    expect(screen.getByRole('button', { name: 'Act' })).toBeInTheDocument();
  });
});
