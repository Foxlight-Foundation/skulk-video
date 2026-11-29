import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { AddTile } from './AddTile';

describe('AddTile', () => {
  it('is a dashed button that adds on click', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<AddTile label="+ New render" onClick={onClick} />);
    const tile = screen.getByRole('button', { name: '+ New render' });
    expect(tile).toHaveStyle({ borderStyle: 'dashed', color: theme.color.text.muted });
    await user.click(tile);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('takes the shape it is asked for', () => {
    // jsdom does not compute aspect-ratio; the declared rule is read instead.
    const ratio = (): string => {
      const tile = screen.getByTestId('tile').firstElementChild as Element;
      for (const sheet of Array.from(document.styleSheets)) {
        for (const rule of Array.from(sheet.cssRules)) {
          if (rule instanceof CSSStyleRule && tile.matches(rule.selectorText) && rule.style.aspectRatio !== '') {
            // Serialised without spaces by jsdom; the shape is what matters.
            return rule.style.aspectRatio.replace(/\s+/g, '');
          }
        }
      }
      return '';
    };
    const { rerender } = renderWithTheme(<AddTile data-testid="tile" label="+" onClick={vi.fn()} />);
    expect(ratio()).toBe('16/9');
    rerender(<AddTile data-testid="tile" label="+" aspect="4:3" onClick={vi.fn()} />);
    expect(ratio()).toBe('4/3');
    rerender(<AddTile data-testid="tile" label="+" aspect="1:1" onClick={vi.fn()} />);
    expect(ratio()).toBe('1/1');
  });

  it('reserves a tile foot when captioned, so it stands as tall as the tiles beside it', () => {
    const { rerender } = renderWithTheme(<AddTile data-testid="tile" label="+" aspect="4:3" captioned onClick={vi.fn()} />);
    expect(screen.getByTestId('tile').children).toHaveLength(2);
    rerender(<AddTile data-testid="tile" label="+" aspect="4:3" onClick={vi.fn()} />);
    expect(screen.getByTestId('tile').children).toHaveLength(1);
  });
});
