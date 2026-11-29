import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { wirePath } from './path';
import { Wire } from './Wire';

describe('Wire', () => {
  it('draws a cubic with a minimum handle length', () => {
    expect(wirePath([0, 0], [200, 50])).toBe('M0 0 C 100 0, 100 50, 200 50');
    expect(wirePath([0, 0], [20, 50])).toBe('M0 0 C 40 0, -20 50, 20 50');
  });

  it('strokes in the port colour, full strength for prompts', () => {
    const { getByTestId } = renderWithTheme(
      <svg>
        <Wire data-testid="wire" from={[0, 0]} to={[100, 0]} type="prompt" flowing />
      </svg>,
    );
    const wire = getByTestId('wire');
    expect(wire).toHaveAttribute('d', 'M0 0 C 50 0, 50 0, 100 0');
    expect(wire).toHaveStyle({ stroke: theme.color.port.prompt, strokeDasharray: '6 6' });
  });

  it('thickens when active and turns red with short dashes for an invalid drop', () => {
    const { getByTestId, rerender } = renderWithTheme(
      <svg>
        <Wire data-testid="wire" from={[0, 0]} to={[100, 0]} state="active" />
      </svg>,
    );
    expect(getByTestId('wire')).toHaveStyle({ strokeWidth: '3', strokeOpacity: '1' });
    rerender(
      <svg>
        <Wire data-testid="wire" from={[0, 0]} to={[100, 0]} type="prompt" flowing state="invalid" />
      </svg>,
    );
    expect(getByTestId('wire')).toHaveStyle({ stroke: theme.color.danger, strokeDasharray: '2 4' });
  });
});
