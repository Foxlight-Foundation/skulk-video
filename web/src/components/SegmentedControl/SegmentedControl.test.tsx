import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { SegmentedControl } from './SegmentedControl';

const options = [
  { label: 'Text → video', value: 't2va' },
  { label: 'Image → video', value: 'fl2va' },
] as const;

describe('SegmentedControl', () => {
  it('is a radio group with the selected segment raised', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<SegmentedControl options={options} value="t2va" onChange={onChange} aria-label="Mode" />);
    expect(screen.getByRole('group', { name: 'Mode' })).toBeInTheDocument();
    const on = screen.getByRole('radio', { name: 'Text → video' });
    expect(on).toBeChecked();
    expect(on.closest('label')).toHaveStyle({ backgroundColor: theme.color.surface.selected, fontWeight: '600' });
    const off = screen.getByRole('radio', { name: 'Image → video' });
    expect(off).not.toBeChecked();
    expect(off.closest('label')).toHaveStyle({ color: theme.color.text.muted });
    await user.click(off);
    expect(onChange).toHaveBeenCalledWith('fl2va');
    // Native radios: the arrow keys move the choice from the focused one.
    on.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('fl2va');
  });

  it('reports choosing the selected option again, and marks it departed', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onReselect = vi.fn();
    renderWithTheme(
      <SegmentedControl options={[{ label: 'Draft', value: 'draft' }, { label: 'Best', value: 'best' }]} value="draft" onChange={onChange} onReselect={onReselect} departed aria-label="Quality" />,
    );
    const draft = screen.getByRole('radio', { name: 'Draft' });
    // The dot is decoration: the option keeps its plain name.
    expect(draft.closest('label')?.querySelector('span[aria-hidden]')).not.toBeNull();
    await user.click(draft);
    expect(onReselect).toHaveBeenCalledWith('draft');
    expect(onChange).not.toHaveBeenCalled();
    // Choosing another option is a change, not a reselect.
    await user.click(screen.getByRole('radio', { name: 'Best' }));
    expect(onChange).toHaveBeenCalledWith('best');
    expect(onReselect).toHaveBeenCalledTimes(1);
  });

  it('takes the pill shape for the top bar', () => {
    renderWithTheme(<SegmentedControl data-testid="view" shape="pill" options={[{ label: 'Simple', value: 'simple' }, { label: 'Graph', value: 'graph' }]} value="graph" onChange={() => undefined} aria-label="View" />);
    expect(screen.getByTestId('view')).toHaveStyle({ borderRadius: theme.radius.pill });
  });
});
