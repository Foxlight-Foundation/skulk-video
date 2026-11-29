import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Tag } from './Tag';

describe('Tag', () => {
  it('is a muted mono uppercase tag by default', () => {
    const { getByText } = renderWithTheme(<Tag>IMG</Tag>);
    expect(getByText('IMG')).toHaveStyle({
      fontFamily: theme.font.mono,
      textTransform: 'uppercase',
      color: theme.color.text.label,
      backgroundColor: theme.color.fill.hover,
    });
  });

  it('takes the starlight and foxlight tones', () => {
    const { getByText } = renderWithTheme(
      <>
        <Tag tone="star">5 nodes</Tag>
        <Tag tone="live">H3</Tag>
      </>,
    );
    expect(getByText('5 nodes')).toHaveStyle({ color: theme.color.starlight });
    expect(getByText('H3')).toHaveStyle({ color: theme.color.foxlight });
  });
});
