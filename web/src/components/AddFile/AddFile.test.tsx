import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { AddFile } from './AddFile';

describe('AddFile', () => {
  it('hands the chosen files on, and waits while busy', async () => {
    const user = userEvent.setup();
    const onFiles = vi.fn();
    const { rerender } = renderWithTheme(<AddFile label="Add a clip" accept="video/mp4" onFiles={onFiles} />);
    const clip = new File(['x'], 'dancer.mp4', { type: 'video/mp4' });
    await user.upload(screen.getByLabelText('Add a clip'), clip);
    expect(onFiles).toHaveBeenCalledWith([clip]);
    rerender(<AddFile label="Add a clip" accept="video/mp4" onFiles={onFiles} busy />);
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled();
  });
});
