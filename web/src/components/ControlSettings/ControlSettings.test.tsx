import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { ControlSettings } from './ControlSettings';
import type { ControlSettingsProps } from './ControlSettings.types';

const props = (over: Partial<ControlSettingsProps> = {}): ControlSettingsProps => ({
  noun: 'Region',
  strength: null,
  defaultStrength: 1,
  strengthBounds: [0, 10],
  onStrength: vi.fn(),
  strengthHint: 'How hard it holds.',
  start: null,
  end: null,
  defaultWindow: [0, 1],
  onWindow: vi.fn(),
  windowHint: 'Which part of the render.',
  ...over,
});

describe('ControlSettings', () => {
  it('names its fields by the noun and starts at the card defaults', () => {
    renderWithTheme(<ControlSettings {...props()} />);
    expect(screen.getByRole('textbox', { name: 'Region strength' })).toHaveAttribute('placeholder', '1');
    expect(screen.getByRole('textbox', { name: 'Region from' })).toHaveAttribute('placeholder', '0');
    expect(screen.getByRole('textbox', { name: 'Region until' })).toHaveAttribute('placeholder', '1');
    expect(screen.getByText('card default')).toBeInTheDocument();
    expect(screen.getByText('How hard it holds.')).toBeInTheDocument();
  });

  it('commits a strength within the bounds and one end of the window at a time', async () => {
    const user = userEvent.setup();
    const onStrength = vi.fn();
    const onWindow = vi.fn();
    renderWithTheme(<ControlSettings {...props({ onStrength, onWindow, start: 0.2 })} />);
    await user.type(screen.getByRole('textbox', { name: 'Region strength' }), '0.4');
    await user.tab();
    expect(onStrength).toHaveBeenLastCalledWith(0.4);
    await user.type(screen.getByRole('textbox', { name: 'Region until' }), '0.9');
    await user.tab();
    expect(onWindow).toHaveBeenLastCalledWith(0.2, 0.9);
  });

  it('refuses a window that stops before it starts', () => {
    renderWithTheme(<ControlSettings {...props({ start: 0.8, end: 0.2 })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('It must start before it stops.');
  });
});
