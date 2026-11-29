import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../../api/instance';
import type { AssetRecord, StudioClient } from '../../api';
import { useAssetsStore, useComposerStore, useNoticesStore, useReadinessStore, useRenderStore, useSessionStore } from '../../state';
import { renderWithTheme } from '../../test/render';
import { Library } from './Library';

const assets: AssetRecord[] = [
  { sha256: 'a'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 2202009, added_at: Math.floor(Date.now() / 1000), label: 'keyframe_dawn.png', width: 1536, height: 1024 },
  { sha256: 'b'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 9000000, added_at: 1, label: 'harbour.mp4' },
  { sha256: 'c'.repeat(64), kind: 'audio', media_type: 'audio/wav', size_bytes: 300000, added_at: 1 },
];

describe('Library', () => {
  const client = {
    assets: { list: vi.fn(), label: vi.fn(), remove: vi.fn(), upload: vi.fn() },
    media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/s/t/media/assets/${sha}`) },
  };
  beforeEach(() => {
    useAssetsStore.setState({ assets, count: 3, truncated: false, uploading: 0, error: null, listed: true, listError: null });
    useComposerStore.getState().reset();
    useNoticesStore.setState({ notices: [] });
    useSessionStore.setState({ view: 'library', workspace: 'graph' });
    client.assets.label.mockReset();
    client.assets.remove.mockReset();
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('lists the assets with counts, filters and searches, and inspects one', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    renderWithTheme(<Library />);
    expect(screen.getByText('3 assets')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Images 1' })).toBeInTheDocument();
    expect(screen.getByText('Pick an asset')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clips 1' }));
    expect(screen.queryByRole('button', { name: 'keyframe_dawn.png' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'All 3' }));
    // The advertised shortcut puts focus in the search field, from wherever focus is.
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard('{Meta>}f{/Meta}');
    expect(screen.getByRole('searchbox', { name: 'Search assets' })).toHaveFocus();
    await user.keyboard('dawn');
    expect(screen.getAllByRole('button', { name: /\.png|\.mp4|cccccccccc/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'keyframe_dawn.png' }));
    expect(screen.getByText(/1536×1024 · 2.1 MB · added today/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use as start frame' })).toBeInTheDocument();
  });

  it('offers an LTX draft only what LTX can use: frames and source audio', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'ltx', engines: [{ model: 'ltx', family: 'ltx-2.5', audio_conditioning: true, default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 }] } });
    renderWithTheme(<Library />);
    await user.click(screen.getByRole('button', { name: 'keyframe_dawn.png' }));
    expect(screen.getByRole('button', { name: 'Use as start frame' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use as style ref' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Follow this/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'cccccccccc' }));
    expect(screen.queryByRole('button', { name: 'Use as audio ref' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Use as source audio' }));
    expect(useComposerStore.getState().workflow.audio_conditioning).toEqual({ start_seconds: 0 });
    expect(useComposerStore.getState().references.map((reference) => reference.role)).toEqual(['reference']);
    useReadinessStore.setState({ report: null });
  });

  it('uses an asset in compose, renames it, and deletes it', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    client.assets.label.mockResolvedValue({ count: 3, assets: [{ ...assets[0], label: 'dawn.png' }, assets[1], assets[2]] });
    client.assets.remove.mockResolvedValue({ count: 2, assets: [assets[1], assets[2]] });
    renderWithTheme(<Library />);
    await user.click(screen.getByRole('button', { name: 'keyframe_dawn.png' }));
    await user.click(screen.getByRole('button', { name: 'Use as start frame' }));
    expect(useComposerStore.getState().references).toEqual([{ role: 'first_frame', sha256: 'a'.repeat(64), label: 'keyframe_dawn.png', kind: 'image' }]);
    // Attaching leads to the Compose tab on the operator's workspace.
    expect(useSessionStore.getState().view).toBe('graph');
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    const field = screen.getByRole('textbox', { name: 'Label' });
    await user.clear(field);
    await user.type(field, 'dawn.png{Enter}');
    expect(client.assets.label).toHaveBeenCalledWith('a'.repeat(64), 'dawn.png');
    expect(await screen.findByRole('button', { name: 'dawn.png' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'dawn.png' }));
    useComposerStore.getState().addReference({ role: 'reference', sha256: 'a'.repeat(64), label: 'dawn.png', kind: 'image' });
    // The first press asks; the second deletes.
    await user.click(screen.getByRole('button', { name: 'Delete dawn.png' }));
    expect(client.assets.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete dawn.png for good' }));
    expect(client.assets.remove).toHaveBeenCalledWith('a'.repeat(64));
    expect(await screen.findByText('Pick an asset')).toBeInTheDocument();
    expect(useComposerStore.getState().references).toEqual([]);
  });

  it('follows a clip or a picture, never a sound', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Library />);
    await user.click(screen.getByRole('button', { name: 'harbour.mp4' }));
    await user.click(screen.getByRole('button', { name: 'Follow this clip' }));
    expect(useComposerStore.getState().references).toEqual([{ role: 'control', sha256: 'b'.repeat(64), label: 'harbour.mp4', kind: 'video' }]);
    useSessionStore.setState({ view: 'library' });
    await user.click(screen.getByRole('button', { name: 'keyframe_dawn.png' }));
    await user.click(screen.getByRole('button', { name: 'Follow this picture' }));
    // A shot follows one clip; the newer choice replaces the older.
    expect(useComposerStore.getState().references.map((reference) => reference.label)).toEqual(['keyframe_dawn.png']);
    useSessionStore.setState({ view: 'library' });
    await user.click(screen.getByRole('button', { name: /cccccccccc/ }));
    expect(screen.queryByRole('button', { name: /^Follow this/ })).toBeNull();
  });

  it('tells the operator when an upload is refused', async () => {
    client.assets.upload.mockRejectedValueOnce(new Error('the file is not a media kind the studio accepts'));
    renderWithTheme(<Library />);
    // The input is hidden behind the picker button; the change event is what the screen reads.
    const input = screen.getByLabelText('Add files');
    fireEvent.change(input, { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } });
    await waitFor(() => {
      expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('the file is not a media kind the studio accepts');
    });
  });

  it('keeps the rename editor open and says why when the child refuses the label', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    client.assets.label.mockRejectedValueOnce(new Error('a label is at most 64 characters'));
    renderWithTheme(<Library />);
    await user.click(screen.getByRole('button', { name: 'keyframe_dawn.png' }));
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    const field = screen.getByRole('textbox', { name: 'Label' });
    expect(field).toHaveAttribute('maxlength', '64');
    await user.clear(field);
    await user.type(field, 'too long{Enter}');
    await waitFor(() => {
      expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('a label is at most 64 characters');
    });
    expect(screen.getByRole('textbox', { name: 'Label' })).toBeInTheDocument();
  });

  it('says it is reading before the first answer, and offers a retry when the read fails', async () => {
    const user = userEvent.setup();
    useAssetsStore.setState({ assets: [], count: 0, listed: false, listError: null });
    const { unmount } = renderWithTheme(<Library />);
    expect(screen.getByText('Reading the library')).toBeInTheDocument();
    expect(screen.queryByText('The library is empty')).toBeNull();
    unmount();
    const original = useAssetsStore.getState().refresh;
    const refresh = vi.fn().mockResolvedValue(undefined);
    useAssetsStore.setState({ listed: false, listError: 'the studio did not answer', refresh });
    renderWithTheme(<Library />);
    expect(screen.getByText('The library could not be read')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    useAssetsStore.setState({ refresh: original });
  });

  it('says how many takes use a file before it is deleted', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({ rows: [{ operation_id: 't1', state: 'succeeded', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input: { prompt: 'x', references: [{ role: 'first_frame', asset_sha256: 'a'.repeat(64) }] } }] });
    renderWithTheme(<Library />);
    await user.click(screen.getAllByRole('button', { name: /dawn|^a{10}/ })[0] as HTMLElement);
    expect(screen.getByText('1 take uses this file; once it is deleted it cannot run again.')).toBeInTheDocument();
    useRenderStore.setState({ rows: [] });
  });
});
