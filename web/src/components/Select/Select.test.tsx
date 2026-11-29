import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { Option, Select } from './Select';

describe('Select', () => {
  it('shows the trigger closed and toggles', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    renderWithTheme(
      <Select label="audio" value="generated" open={false} onToggle={onToggle}>
        <Option onSelect={() => undefined}>off</Option>
      </Select>,
    );
    const trigger = screen.getByRole('button', { name: /audio generated/ });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('group', { name: 'Choices' })).toBeNull();
    await user.click(trigger);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('lists options while open, the selected one on the amber rail', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithTheme(
      <Select value="generated" open onToggle={() => undefined}>
        <Option selected onSelect={() => undefined} meta="H3">
          generated
        </Option>
        <Option onSelect={onSelect}>off</Option>
      </Select>,
    );
    const choices = within(screen.getByRole('group', { name: 'Choices' }));
    const selected = choices.getByRole('button', { name: /generated/ });
    expect(selected).toHaveAttribute('aria-pressed', 'true');
    expect(selected).toHaveStyle({ borderLeftColor: theme.color.foxlight, backgroundColor: theme.color.fill.live });
    await user.click(choices.getByRole('button', { name: 'off' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('opens a long list in the flow when asked, so a scrolling panel cannot cut it off', () => {
    renderWithTheme(
      <Select value="res_multistep" open inline onToggle={() => undefined}>
        <Option selected onSelect={() => undefined}>
          res_multistep
        </Option>
        <Option onSelect={() => undefined}>euler</Option>
      </Select>,
    );
    expect(screen.getByRole('group', { name: 'Choices' })).toHaveStyle({ position: 'static' });
  });
});
