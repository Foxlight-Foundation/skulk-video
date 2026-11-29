import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { AppShell } from './AppShell';

describe('AppShell', () => {
  it('paints the void, places the bar above the body and the footer beneath', () => {
    renderWithTheme(
      <AppShell data-testid="shell" bar={<div>bar</div>} footer={<div>footer</div>}>
        <p>body</p>
      </AppShell>,
    );
    const shell = screen.getByTestId('shell');
    expect(shell).toHaveStyle({ backgroundColor: theme.color.surface.page });
    expect(shell).toHaveAttribute('data-glow', 'true');
    expect(screen.getByRole('main')).toHaveTextContent('body');
    // The legal line rests in the flow beneath the body, never over it.
    expect(shell).toHaveStyle({ display: 'flex', flexDirection: 'column' });
    expect(screen.getByRole('main')).toHaveStyle({ flexGrow: '1' });
    const order = Array.from(shell.children).map((child) => child.textContent);
    expect(order).toEqual(['bar', 'body', 'footer']);
    // The bar stays at the top of the window; the body scrolls under it.
    expect(screen.getByText('bar').parentElement).toHaveStyle({ position: 'sticky', top: '0px' });
  });

  it('drops the glow for the graph', () => {
    renderWithTheme(
      <AppShell data-testid="shell" glow={false}>
        <p>canvas</p>
      </AppShell>,
    );
    expect(screen.getByTestId('shell')).toHaveAttribute('data-glow', 'false');
  });
});
