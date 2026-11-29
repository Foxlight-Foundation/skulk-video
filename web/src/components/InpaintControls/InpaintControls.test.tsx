import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { InpaintControls } from './InpaintControls';
import type { InpaintControlsProps } from './InpaintControls.types';

const source = { sha256: 'a'.repeat(64), kind: 'video' as const, media_type: 'video/mp4', size_bytes: 100, label: 'Street', added_at: 1 };
const mask = { sha256: 'b'.repeat(64), kind: 'image' as const, media_type: 'image/png', size_bytes: 100, label: 'Mask', added_at: 1 };
const props = (): InpaintControlsProps => ({ value: { left: 64, top: 64 }, size: '640x512', assets: [source, mask], references: [], onChange: vi.fn(), onSize: vi.fn(), onSource: vi.fn(), assetUrl: (digest) => `http://localhost/assets/${digest}` });

describe('InpaintControls', () => {
  it('requires an explicit source and never invents measured dimensions', async () => {
    const p = props(); renderWithTheme(<InpaintControls {...p} />);
    expect(screen.getByRole('button', { name: 'Paint source mask' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Inpainting mask' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Inpainting source clip' }), source.sha256);
    expect(p.onSource).toHaveBeenCalledWith('source', source);
  });
  it('uses actual preview dimensions for painting and shows a placement refusal', async () => {
    const p = props(); renderWithTheme(<InpaintControls {...p} size="512x384" references={[{ role: 'source', sha256: source.sha256, kind: 'video', label: 'Street' }]} />);
    const clip = screen.getByLabelText('Inpainting source preview');
    Object.defineProperties(clip, { videoWidth: { value: 512 }, videoHeight: { value: 384 }, duration: { value: 25 / 24 } });
    fireEvent.loadedMetadata(clip);
    expect(screen.getByRole('alert')).toHaveTextContent('complete source must fit');
    expect(screen.getByRole('button', { name: 'Paint source mask' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Fit canvas around source' }));
    expect(p.onSize).toHaveBeenCalledWith('512x384');
    expect(p.onChange).toHaveBeenCalledWith({ left: 0, top: 0 });
  });
  it('fits the canvas inside the allowed range and the card\'s shortest edge', async () => {
    const p = props(); renderWithTheme(<InpaintControls {...p} minShortEdge={256} references={[{ role: 'source', sha256: source.sha256, kind: 'video', label: 'Street' }]} />);
    const clip = screen.getByLabelText('Inpainting source preview');
    Object.defineProperties(clip, { videoWidth: { value: 96 }, videoHeight: { value: 40 }, duration: { value: 1 } });
    fireEvent.loadedMetadata(clip);
    await userEvent.click(screen.getByRole('button', { name: 'Fit canvas around source' }));
    // 96 rounds to 128, the least edge; 40 would be 64, below 128 and the card's 256.
    expect(p.onSize).toHaveBeenCalledWith('128x256');
  });
  it('offers no mask for a source the library reads as larger than any canvas', () => {
    const huge = { ...source, width: 16000, height: 16000, seconds: 1 };
    const p = props(); renderWithTheme(<InpaintControls {...p} assets={[huge, mask]} references={[{ role: 'source', sha256: source.sha256, kind: 'video', label: 'Street' }]} />);
    expect(screen.getByRole('button', { name: 'Keep source; expand canvas only' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Fit canvas around source' })).toBeNull();
  });
  it('does not carry one source preview into a different source', () => {
    const p = props(); const first = { role: 'source' as const, sha256: source.sha256, kind: 'video' as const, label: 'Street' };
    const view = renderWithTheme(<InpaintControls {...p} references={[first]} />);
    const clip = screen.getByLabelText('Inpainting source preview');
    Object.defineProperties(clip, { videoWidth: { value: 512 }, videoHeight: { value: 384 }, duration: { value: 1 } }); fireEvent.loadedMetadata(clip);
    view.rerender(<InpaintControls {...p} references={[{ ...first, sha256: 'c'.repeat(64) }]} />);
    expect(screen.getByRole('button', { name: 'Paint source mask' })).toBeDisabled();
  });
  it('keeps static and moving masks explicit and accepts an optional opening', async () => {
    const p = props(); renderWithTheme(<InpaintControls {...p} references={[{ role: 'source', sha256: source.sha256, kind: 'video', label: 'Street' }]} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Inpainting mask' }), mask.sha256);
    expect(p.onSource).toHaveBeenCalledWith('mask', mask);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Inpainting opening image' }), mask.sha256);
    expect(p.onSource).toHaveBeenCalledWith('first_frame', mask);
    expect(screen.getByText(/silent mask video/)).toBeInTheDocument();
    expect(screen.queryByText(/ControlNet|strength window/)).not.toBeInTheDocument();
  });
});
