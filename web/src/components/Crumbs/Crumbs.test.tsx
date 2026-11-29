import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Crumbs } from './Crumbs';

describe('Crumbs', () => {
  it('links the trail and marks the current page', async () => {
    const user = userEvent.setup();
    const onRenders = vi.fn();
    renderWithTheme(<Crumbs items={[{ label: 'Renders', onClick: onRenders }, { label: 'Shot 01' }, { label: 'take 4' }]} badge={<span>badge</span>} />);
    // The top bar owns the landmark; the trail itself is a list.
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('list')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Renders' }));
    expect(onRenders).toHaveBeenCalledTimes(1);
    const current = screen.getByText('take 4');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveStyle({ color: theme.color.text.heading, fontWeight: theme.font.weight.semibold });
    expect(screen.getByText('Shot 01').tagName).toBe('SPAN');
    expect(screen.getByText('badge')).toBeInTheDocument();
  });
});
