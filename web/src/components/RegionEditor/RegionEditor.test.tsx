import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { RegionEditor } from './RegionEditor';
import type { RegionEditorProps } from './RegionEditor.types';

const props = (over: Partial<RegionEditorProps> = {}): RegionEditorProps => ({
  mask: new URL('http://127.0.0.1:1/s/t/media/assets/abc'),
  source: 'take · seed 7',
  onStop: vi.fn(),
  shared: false,
  strength: null,
  defaultStrength: 1,
  strengthBounds: [0, 10],
  onStrength: vi.fn(),
  start: null,
  end: null,
  defaultWindow: [0, 1],
  onWindow: vi.fn(),
  ...over,
});

describe('RegionEditor', () => {
  it('shows the painted mask over its take, with the ControlNet at its defaults', () => {
    renderWithTheme(<RegionEditor {...props()} />);
    expect(screen.getByRole('img', { name: /painted region/ })).toHaveAttribute('src', 'http://127.0.0.1:1/s/t/media/assets/abc');
    expect(screen.getByText('take · seed 7')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Region strength' })).toHaveAttribute('placeholder', '1');
    expect(screen.getByText(/holds to the take around the region/)).toBeInTheDocument();
  });

  it('says one strength steers both when the shot also follows a clip', () => {
    renderWithTheme(<RegionEditor {...props({ shared: true, mask: null })} />);
    expect(screen.getByText(/the region and the followed clip alike/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('stops regenerating', async () => {
    const user = userEvent.setup();
    const onStop = vi.fn();
    renderWithTheme(<RegionEditor {...props({ onStop })} />);
    await user.click(screen.getByRole('button', { name: 'Stop regenerating' }));
    expect(onStop).toHaveBeenCalled();
  });
});
