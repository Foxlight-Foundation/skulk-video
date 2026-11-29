import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { SettingRow } from './SettingRow';

describe('SettingRow', () => {
  it('puts the label over its description with the control beside', () => {
    renderWithTheme(<SettingRow label="Keep model resident" description="Holds VRAM on the host." control={<button type="button">switch</button>} />);
    expect(screen.getByText('Keep model resident')).toHaveStyle({ fontWeight: theme.font.weight.semibold });
    expect(screen.getByText('Holds VRAM on the host.')).toHaveStyle({ color: theme.color.text.muted });
    expect(screen.getByRole('button', { name: 'switch' })).toBeInTheDocument();
  });
});
