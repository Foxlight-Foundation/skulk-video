import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { NodeAssetRow } from './NodeAssetRow';

describe('NodeAssetRow', () => {
  it('names the source with its kind tag', () => {
    renderWithTheme(<NodeAssetRow name="keyframe_dawn.png" tag="IMG" />);
    expect(screen.getByText('keyframe_dawn.png')).toBeInTheDocument();
    expect(screen.getByText('IMG')).toBeInTheDocument();
  });
});
