import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { ComposeBar } from './ComposeBar';

describe('ComposeBar', () => {
  it('shows the prompt in one line with mono facts and the live one in amber', () => {
    renderWithTheme(<ComposeBar data-testid="bar" prompt="A red fox" facts={['i2va', '4 s']} liveFact="guide running" actions={<button type="button">Render</button>} />);
    expect(screen.getByTestId('bar')).toHaveStyle({ minHeight: theme.layout.composeBar });
    expect(screen.getByText('A red fox')).toHaveStyle({ whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
    expect(screen.getByText('i2va')).toBeInTheDocument();
    expect(screen.getByText('guide running')).toHaveStyle({ color: theme.color.foxlight });
    expect(screen.getByRole('button', { name: 'Render' })).toBeInTheDocument();
  });

  it('lists what changed since the last take on a second line, and nothing when nothing did', () => {
    const { rerender } = renderWithTheme(<ComposeBar prompt="p" facts={[]} diff={['length 4 → 8 s', 'prompt']} />);
    const line = screen.getByLabelText('Changes since the last take');
    expect(line).toHaveTextContent('since the last take');
    expect(line).toHaveTextContent('length 4 → 8 s');
    expect(line).toHaveTextContent('prompt');
    rerender(<ComposeBar prompt="p" facts={[]} diff={[]} />);
    expect(screen.queryByLabelText('Changes since the last take')).toBeNull();
  });
});
