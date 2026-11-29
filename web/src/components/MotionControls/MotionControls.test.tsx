import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { MotionControls } from './MotionControls';

const opening = { sha256: 'a'.repeat(64), kind: 'image' as const, media_type: 'image/png', size_bytes: 1, label: 'Opening', added_at: 1 };
const paths = { sha256: 'b'.repeat(64), kind: 'data' as const, media_type: 'application/json', size_bytes: 100, label: 'Fox paths', added_at: 1 };
describe('MotionControls', () => {
  it('attaches opening and paths independently and clears the selected paths', async () => {
    const user = userEvent.setup(); const onSource = vi.fn(); const onChange = vi.fn();
    renderWithTheme(<MotionControls assets={[opening, paths]} references={[]} value={null} onSource={onSource} onChange={onChange} />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Motion opening image' }), opening.sha256);
    expect(onSource).toHaveBeenLastCalledWith('first_frame', opening);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Motion path asset' }), paths.sha256);
    expect(onSource).toHaveBeenLastCalledWith('motion_tracks', paths);
    expect(onChange).toHaveBeenLastCalledWith({ adapter_strength: 1, guide_strength: 1 });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Motion path asset' }), '');
    expect(onSource).toHaveBeenLastCalledWith('motion_tracks', null);
  });
  it('changes path attention without changing adapter influence', async () => {
    const user = userEvent.setup(); const onChange = vi.fn();
    renderWithTheme(<MotionControls assets={[]} references={[]} value={{ adapter_strength: 0.5, guide_strength: 1 }} onSource={vi.fn()} onChange={onChange} />);
    await user.clear(screen.getByRole('textbox', { name: 'Motion guide influence' }));
    await user.type(screen.getByRole('textbox', { name: 'Motion guide influence' }), '0.4'); await user.tab();
    expect(onChange).toHaveBeenLastCalledWith({ adapter_strength: 0.5, guide_strength: 0.4 });
  });
});
