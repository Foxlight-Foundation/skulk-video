import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { MetaBadge } from './MetaBadge';

describe('MetaBadge', () => {
  it('is a mono starlight pill of facts', () => {
    renderWithTheme(<MetaBadge>5 NODES · 4 WIRES</MetaBadge>);
    expect(screen.getByText('5 NODES · 4 WIRES')).toHaveStyle({
      fontFamily: theme.font.mono,
      color: theme.color.starlight,
      backgroundColor: theme.color.fill.hover,
      textTransform: 'uppercase',
    });
  });
});
