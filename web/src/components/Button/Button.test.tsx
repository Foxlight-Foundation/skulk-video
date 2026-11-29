import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Button } from './Button';

describe('Button', () => {
  it('is a secondary, medium, plain button by default', () => {
    renderWithTheme(<Button>Plan</Button>);
    const button = screen.getByRole('button', { name: 'Plan' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveStyle({ borderColor: theme.color.line.control });
    expect(button).not.toBeDisabled();
  });

  it('carries the foxlight gradient and glow as primary, with the shortcut hidden from readers', () => {
    renderWithTheme(
      <Button variant="primary" shortcut="⌘↵">
        Render
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Render' });
    expect(button).toHaveStyle({ boxShadow: theme.shadow.glow, color: theme.color.onFoxlight });
    expect(button).toHaveTextContent('⌘↵');
  });

  it('outlines danger in red and never fills it', () => {
    renderWithTheme(<Button variant="danger">Cancel</Button>);
    const button = screen.getByRole('button', { name: 'Cancel' });
    expect(button).toHaveStyle({ color: theme.color.danger, borderColor: theme.color.line.danger });
    expect(button).toHaveStyle({ backgroundColor: 'rgba(0, 0, 0, 0)' });
  });

  it('calls onClick when enabled and swallows it when disabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = renderWithTheme(<Button onClick={onClick}>Plan</Button>);
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <Button onClick={onClick} disabled>
        Plan
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Plan' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
