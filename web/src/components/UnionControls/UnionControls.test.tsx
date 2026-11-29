import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { UnionControls } from './UnionControls';
import type { UnionControlsProps } from './UnionControls.types';

const props = (): UnionControlsProps => ({
  engine: { model: 'ltx-union', family: 'ltx-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 768, draft_short_edge: 448, default_seconds: 1, fps: 24, union_control: true, union_guides: [{ kind: 'edges', modes: ['t2va'] }] },
  mode: 't2va', value: null, references: [], assets: [{ sha256: 'a'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 10, added_at: 1, label: 'Motion' }], onChange: vi.fn(), onSource: vi.fn(),
});

describe('UnionControls', () => {
  it('selects and clears the actual clip without sending H3 settings', async () => {
    const p = props(); const user = userEvent.setup(); renderWithTheme(<UnionControls {...p} />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Union guide clip' }), 'a'.repeat(64));
    expect(p.onSource).toHaveBeenCalledWith('control', p.assets[0]);
    expect(p.onChange).toHaveBeenCalledWith({ guide: 'edges', preprocessed: false, adapter_strength: 1, guide_strength: 1 });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Union guide clip' }), '');
    expect(p.onSource).toHaveBeenLastCalledWith('control', null);
    expect(p.onChange).toHaveBeenLastCalledWith(null);
  });
  it('keeps missing native processors disabled until the user chooses a prepared map', () => {
    const p = props(); const rendered = renderWithTheme(<UnionControls {...p} />);
    // Until a guide clip is chosen Union is off, so its settings wait rather
    // than turning it on when touched.
    expect(screen.queryByRole('option', { name: 'Pose' })).toBeNull();
    rendered.rerender(<UnionControls {...p} value={{ guide: 'edges' }} />);
    expect(screen.getByRole('option', { name: 'Pose' })).toBeDisabled();
    rendered.rerender(<UnionControls {...p} value={{ guide: 'pose', preprocessed: true }} />);
    expect(screen.getByRole('option', { name: 'Pose' })).toBeEnabled();
  });
  it('changes guide influence independently and bounds adapter influence', async () => {
    const p = props(); const user = userEvent.setup(); renderWithTheme(<UnionControls {...p} value={{ guide: 'edges', guide_strength: 1, adapter_strength: 1 }} />);
    const influence = screen.getByRole('textbox', { name: 'Union guide influence' });
    await user.clear(influence); await user.type(influence, '0.5'); await user.tab();
    expect(p.onChange).toHaveBeenCalledWith({ guide: 'edges', guide_strength: 0.5, adapter_strength: 1 });
    const adapter = screen.getByRole('textbox', { name: 'Union adapter influence' });
    await user.clear(adapter); await user.type(adapter, '3'); await user.tab();
    expect(p.onChange).not.toHaveBeenCalledWith(expect.objectContaining({ adapter_strength: 3 }));
  });
});
