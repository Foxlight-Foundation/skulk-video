import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { LegalFooter } from './LegalFooter';

describe('LegalFooter', () => {
  it('names the license in quiet mono and makes no claim of its own', async () => {
    const user = userEvent.setup();
    const onLicense = vi.fn();
    renderWithTheme(<LegalFooter data-testid="foot" onLicense={onLicense} />);
    // The foot carries the license the model requires and nothing else; a
    // claim about where renders run belongs to a screen that knows.
    expect(screen.getByTestId('foot')).toHaveTextContent('MiniMax H3 license');
    expect(screen.getByTestId('foot').textContent).not.toMatch(/^ · /);
    // In the page's flow, so it never covers a control.
    expect(screen.getByTestId('foot')).toHaveStyle({ fontFamily: theme.font.mono, color: theme.color.text5, position: 'relative' });
    await user.click(screen.getByRole('button', { name: 'MiniMax H3 license' }));
    expect(onLicense).toHaveBeenCalledTimes(1);
  });

  it('keeps the license as plain text without a handler', () => {
    renderWithTheme(<LegalFooter />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/MiniMax H3 license/)).toBeInTheDocument();
  });

  it('names the selected LTX license after MiniMax H3, each opening its own', async () => {
    const user = userEvent.setup();
    const onLicense = vi.fn();
    const onNotice = vi.fn();
    renderWithTheme(<LegalFooter data-testid="foot" modelName="LTX-2.5" onLicense={onLicense} onNotice={onNotice} />);
    // The H3 name stays in every projection, whichever card is selected.
    expect(screen.getByTestId('foot')).toHaveTextContent('MiniMax H3 license · LTX-2.5 license');
    await user.click(screen.getByRole('button', { name: 'LTX-2.5 license' }));
    expect(onLicense).toHaveBeenCalledTimes(1);
    expect(onNotice).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'MiniMax H3 license' }));
    expect(onNotice).toHaveBeenCalledTimes(1);
  });

  it('sets a note before the license when a screen makes one', () => {
    renderWithTheme(<LegalFooter data-testid="foot">Assets stay on this machine</LegalFooter>);
    expect(screen.getByTestId('foot')).toHaveTextContent('Assets stay on this machine · MiniMax H3 license');
  });
});
