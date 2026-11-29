import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { SectionLabel } from './SectionLabel';

describe('SectionLabel', () => {
  it('sets the label in mono, uppercase and tracked', () => {
    const { getByText } = renderWithTheme(<SectionLabel>Shot 01 · Untitled</SectionLabel>);
    expect(getByText('Shot 01 · Untitled')).toHaveStyle({
      fontFamily: theme.font.mono,
      textTransform: 'uppercase',
      letterSpacing: theme.font.letterSpacing.label,
      color: theme.color.text.label,
    });
  });

  it('shows the right-aligned link in starlight and can be a heading', () => {
    const { getByText, getByTestId } = renderWithTheme(
      <SectionLabel as="h2" right="ALL 14" data-testid="label">
        Renders · today
      </SectionLabel>,
    );
    expect(getByTestId('label').tagName).toBe('H2');
    expect(getByText('ALL 14')).toHaveStyle({ color: theme.color.starlight });
  });
});
