import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../../api/instance';
import type { StudioClient } from '../../api';
import { useAssetsStore } from '../../state';
import { renderWithTheme } from '../../test/render';
import { ReferencePicker } from './ReferencePicker';

describe('ReferencePicker', () => {
  beforeEach(() => {
    setClient({ media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/a/${sha}`) } } as unknown as StudioClient);
    useAssetsStore.setState({ assets: [{ sha256: 'a'.repeat(64), kind: 'image', size_bytes: 1, media_type: 'image/png', label: 'dawn.png', added_at: 1 }], count: 1, truncated: false, uploading: 0, error: null });
  });
  afterEach(() => {
    setClient(null);
  });

  it('falls back to a role the card offers when the model changes while it is open', async () => {
    const user = userEvent.setup();
    const onAttach = vi.fn();
    const { rerender } = renderWithTheme(<ReferencePicker onAttach={onAttach} onClose={vi.fn()} />);
    await user.click(screen.getByRole('radio', { name: 'follow' }));
    // The shot moves to an LTX card, which takes no followed clip.
    rerender(<ReferencePicker ltx onAttach={onAttach} onClose={vi.fn()} />);
    expect(screen.queryByRole('radio', { name: 'follow' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'start frame' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'dawn.png' }));
    expect(onAttach).toHaveBeenCalledWith('first_frame', 'a'.repeat(64), undefined);
  });
});
