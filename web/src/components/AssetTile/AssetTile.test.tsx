import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { AddAsset, AssetTile } from './AssetTile';

describe('AssetTile', () => {
  it('is a pressable tile named after the asset with a kind tag', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<AssetTile name="keyframe_dawn.png" onClick={onClick} />);
    const tile = screen.getByRole('button', { name: 'keyframe_dawn.png' });
    expect(tile).toHaveAttribute('aria-pressed', 'false');
    expect(tile).toHaveTextContent('image');
    await user.click(tile);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is inert without a handler', () => {
    renderWithTheme(<AssetTile name="keyframe_dawn.png" />);
    expect(screen.getByRole('button', { name: 'keyframe_dawn.png' })).toBeDisabled();
  });

  it('rings the selected tile in amber and shows a thumbnail when given', () => {
    renderWithTheme(<AssetTile name="mid.png" selected thumbnail="/media/assets/abc" label="clip · 6s" />);
    const tile = screen.getByRole('button', { name: 'mid.png' });
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    expect(tile).toHaveStyle({ boxShadow: `0 0 0 2px ${theme.color.foxlight}` });
    // The image rides an inline style over the class fallback (jsdom's
    // cascade would report the class shorthand; browsers give the inline
    // declaration precedence).
    expect(tile.style.backgroundImage).toContain('/media/assets/abc');
    expect(tile).toHaveStyle({ backgroundSize: 'cover', backgroundPosition: 'center' });
    expect(tile).toHaveTextContent('clip · 6s');
  });

  it('offers the dashed add tile', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<AddAsset onClick={onClick} />);
    await user.click(screen.getByRole('button', { name: 'Add asset' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
