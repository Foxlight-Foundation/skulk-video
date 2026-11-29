import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Card } from './Card';

describe('Card', () => {
  it('is a card surface with the card border and shadow by default', () => {
    const { getByTestId } = renderWithTheme(<Card data-testid="card">body</Card>);
    const card = getByTestId('card');
    expect(card).toHaveStyle({
      backgroundColor: theme.color.surface.card,
      borderColor: theme.color.line.card,
      boxShadow: theme.shadow.card,
      borderRadius: theme.radius.card,
      padding: '22px',
    });
    expect(card.querySelector('[data-live-rail]')).toBeNull();
  });

  it('shows the amber rail and live border while live', () => {
    const { getByTestId } = renderWithTheme(
      <Card data-testid="card" live>
        body
      </Card>,
    );
    const card = getByTestId('card');
    expect(card).toHaveStyle({ borderColor: theme.color.line.live });
    expect(card.querySelector('[data-live-rail]')).toHaveStyle({ backgroundColor: theme.color.foxlight });
  });

  it('is a raised popover surface when asked, with the hero radius on request', () => {
    const { getByTestId } = renderWithTheme(
      <Card data-testid="card" raised radius="hero" as="section">
        body
      </Card>,
    );
    const card = getByTestId('card');
    expect(card.tagName).toBe('SECTION');
    expect(card).toHaveStyle({
      backgroundColor: theme.color.surface.raised,
      boxShadow: theme.shadow.pop,
      borderRadius: theme.radius.hero,
    });
  });
});
