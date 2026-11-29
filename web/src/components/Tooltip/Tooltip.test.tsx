import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Tooltip } from './Tooltip';

describe('Tooltip', () => {
  it('is a tooltip on the raised surface with its shortcut in mono', () => {
    renderWithTheme(
      <Tooltip id="tip" shortcut="⌘↵">
        Render this take
      </Tooltip>,
    );
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveAttribute('id', 'tip');
    expect(tip).toHaveStyle({ backgroundColor: theme.color.surface.raised, boxShadow: theme.shadow.node });
    expect(screen.getByText('⌘↵')).toHaveStyle({ fontFamily: theme.font.mono, color: theme.color.text.label });
  });

  it('shows the label alone without a shortcut', () => {
    renderWithTheme(<Tooltip>Open in ComfyUI</Tooltip>);
    expect(screen.getByRole('tooltip')).toHaveTextContent(/^Open in ComfyUI$/);
  });
});
