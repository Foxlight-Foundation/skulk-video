import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Stack } from './Stack';

describe('Stack', () => {
  it('lays children out in a column by default', () => {
    const { getByTestId } = renderWithTheme(
      <Stack data-testid="stack">
        <span>a</span>
        <span>b</span>
      </Stack>,
    );
    const root = getByTestId('stack');
    expect(root).toHaveStyle({ display: 'flex', flexDirection: 'column' });
    expect(root).toHaveStyle({ gap: theme.space[3] });
  });

  it('applies direction, gap, alignment and wrapping from props', () => {
    const { getByTestId } = renderWithTheme(
      <Stack data-testid="stack" direction="row" gap={5} align="center" justify="between" wrap>
        <span>a</span>
      </Stack>,
    );
    expect(getByTestId('stack')).toHaveStyle({
      flexDirection: 'row',
      gap: theme.space[5],
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
    });
  });

  it('renders the requested element', () => {
    const { getByTestId } = renderWithTheme(<Stack as="nav" data-testid="stack" />);
    expect(getByTestId('stack').tagName).toBe('NAV');
  });
});
