import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { NavList } from './NavList';

const items = [
  { label: 'All', value: 'all', count: 24 },
  { label: 'Images', value: 'images', count: 9 },
] as const;

describe('NavList', () => {
  it('marks the selected item and changes on click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<NavList items={items} value="all" onChange={onChange} aria-label="Settings" />);
    expect(screen.getByRole('navigation', { name: 'Settings' })).toBeInTheDocument();
    const all = screen.getByRole('button', { name: 'All 24' });
    expect(all).toHaveAttribute('aria-current', 'page');
    expect(all).not.toHaveAttribute('aria-pressed');
    expect(all).toHaveStyle({ backgroundColor: theme.color.surface.selected, fontWeight: theme.font.weight.semibold });
    expect(screen.getByText('24')).toHaveStyle({ fontFamily: theme.font.mono });
    await user.click(screen.getByRole('button', { name: 'Images 9' }));
    expect(onChange).toHaveBeenCalledWith('images');
  });

  it('presses rather than navigates as a filter list', () => {
    renderWithTheme(<NavList kind="filters" items={items} value="images" onChange={() => undefined} aria-label="Library filters" />);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('group', { name: 'Library filters' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Images 9' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All 24' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Images 9' })).not.toHaveAttribute('aria-current');
  });
});
