import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { FramePicker } from './FramePicker';

describe('FramePicker', () => {
  it('offers the four ratios as proportional boxes, the chosen one amber', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<FramePicker value="16:9" size="1344×768" onChange={onChange} />);
    expect(screen.getByRole('radio', { name: '16:9' })).toBeChecked();
    const wide = screen.getByRole('radio', { name: '16:9' });
    expect(wide).toBeChecked();
    expect(wide.closest('label')).toHaveStyle({ width: '38px', height: '22px', borderColor: theme.color.foxlight });
    expect(wide.closest('label')).toHaveTextContent('16:9');
    const tall = screen.getByRole('radio', { name: '9:16' });
    expect(tall.closest('label')).toHaveStyle({ width: '22px', height: '38px' });
    expect(tall.closest('label')).toHaveTextContent('');
    expect(screen.getByText('1344×768 · card default')).toBeInTheDocument();
    await user.click(tall);
    expect(onChange).toHaveBeenCalledWith('9:16');
    wide.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('9:16');
  });

  it('selects no preset for a custom frame, so any preset can be chosen from it', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<FramePicker value={null} onChange={onChange} />);
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toBeChecked();
    }
    await user.click(screen.getByRole('radio', { name: '16:9' }));
    expect(onChange).toHaveBeenCalledWith('16:9');
  });
});
