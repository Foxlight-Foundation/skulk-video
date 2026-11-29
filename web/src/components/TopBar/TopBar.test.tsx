import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { TopBar } from './TopBar';

const tabs = [
  { label: 'Compose', value: 'compose' },
  { label: 'Renders', value: 'renders' },
] as const;

describe('TopBar', () => {
  it('keeps a document action beside the brand in tab and detail views', () => {
    renderWithTheme(<TopBar action={<button type="button">New render</button>} crumbs={<span>Saved take</span>} />);
    expect(screen.getByRole('button', { name: 'New render' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumbs' })).toHaveTextContent('Saved take');
  });
  it('shows the brand and the section pills, marking the active one', async () => {
    const user = userEvent.setup();
    const onTab = vi.fn();
    renderWithTheme(<TopBar data-testid="bar" tabs={tabs} active="compose" onTab={onTab} right={<span>right</span>} />);
    expect(screen.getByTestId('bar')).toHaveStyle({ height: theme.layout.topbar });
    expect(screen.getByRole('link', { name: 'Skulk Video Studio' })).toBeInTheDocument();
    // The brand mark, not a coloured dot.
    expect(screen.getByRole('link', { name: 'Skulk Video Studio' }).querySelector('svg')).not.toBeNull();
    const compose = screen.getByRole('button', { name: 'Compose' });
    expect(compose).toHaveAttribute('aria-current', 'page');
    expect(compose).toHaveStyle({ backgroundColor: theme.color.surface.selected });
    await user.click(screen.getByRole('button', { name: 'Renders' }));
    expect(onTab).toHaveBeenCalledWith('renders');
    expect(screen.getByText('right')).toBeInTheDocument();
  });

  it('disables the pills without a tab handler', () => {
    renderWithTheme(<TopBar tabs={tabs} active="compose" />);
    expect(screen.getByRole('button', { name: 'Renders' })).toBeDisabled();
  });

  it('shows breadcrumbs instead of pills when given', () => {
    renderWithTheme(<TopBar tabs={tabs} active="compose" crumbs={<span>Shot 01</span>} />);
    expect(screen.getByRole('navigation', { name: 'Breadcrumbs' })).toHaveTextContent('Shot 01');
    expect(screen.queryByRole('button', { name: 'Compose' })).toBeNull();
  });
});
