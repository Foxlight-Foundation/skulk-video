import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { FactGrid } from './FactGrid';

describe('FactGrid', () => {
  it('lays mono labels over semibold values in two columns with a mono note', () => {
    renderWithTheme(<FactGrid data-testid="facts" items={[{ label: 'MODEL', value: 'MiniMax H3', meta: 'int8' }, { label: 'MODE', value: 'text → video + audio' }]} />);
    expect(screen.getByTestId('facts')).toHaveStyle({ gridTemplateColumns: 'repeat(2, 1fr)' });
    expect(screen.getByText('MODEL')).toHaveStyle({ fontFamily: theme.font.mono, textTransform: 'uppercase' });
    expect(screen.getByText('MiniMax H3')).toHaveStyle({ fontWeight: theme.font.weight.semibold });
    expect(screen.getByText('int8')).toHaveStyle({ fontFamily: theme.font.mono, color: theme.color.text.label });
  });

  it('runs small and single-column inside a node', () => {
    renderWithTheme(<FactGrid data-testid="facts" size="sm" columns={1} items={[{ label: 'MODE', value: 'i2va' }]} />);
    expect(screen.getByTestId('facts')).toHaveStyle({ gridTemplateColumns: 'repeat(1, 1fr)' });
    expect(screen.getByText('i2va')).toHaveStyle({ fontWeight: theme.font.weight.regular });
  });
});
