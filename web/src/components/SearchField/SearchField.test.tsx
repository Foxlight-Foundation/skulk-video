import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { SearchField } from './SearchField';

describe('SearchField', () => {
  it('is a search box named by its placeholder that reports typing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<SearchField value="" onChange={onChange} placeholder="Search assets" shortcut="⌘F" />);
    const box = screen.getByRole('searchbox', { name: 'Search assets' });
    await user.type(box, 'd');
    expect(onChange).toHaveBeenCalledWith('d');
    expect(screen.getByText('⌘F')).toHaveStyle({ fontFamily: theme.font.mono, color: theme.color.text5 });
  });
});
