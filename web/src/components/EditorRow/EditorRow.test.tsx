import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { EditorRow } from './EditorRow';

describe('EditorRow', () => {
  it('sets the label beside its control', () => {
    renderWithTheme(
      <EditorRow label="Strength">
        <input aria-label="Strength value" />
      </EditorRow>,
    );
    expect(screen.getByText('Strength')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Strength value' })).toBeInTheDocument();
  });
});
