import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { NumberField } from './NumberField';
import { decimalIn } from './parsers';

describe('NumberField', () => {
  it('commits a value as it is typed and holds text that does not parse yet', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    renderWithTheme(<NumberField value={null} parse={decimalIn(0, 2)} onCommit={onCommit} placeholder="1" label="Strength" />);
    const field = screen.getByRole('textbox', { name: 'Strength' });
    expect(field).toHaveAttribute('placeholder', '1');
    // `0` lands as typed; `0.` does not read back as a number yet, so the
    // text is held until `0.8` does.
    await user.type(field, '0.');
    expect(onCommit.mock.calls).toEqual([[0]]);
    await user.type(field, '8');
    expect(onCommit.mock.calls).toEqual([[0], [0.8]]);
  });

  it('returns to the committed value when it loses focus with nonsense', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    renderWithTheme(<NumberField value={0.5} parse={decimalIn(0, 1)} onCommit={onCommit} label="From" />);
    const field = screen.getByRole('textbox', { name: 'From' });
    await user.clear(field);
    await user.type(field, '7');
    await user.tab();
    expect(onCommit).not.toHaveBeenCalledWith(7);
    expect(field).toHaveValue('0.5');
  });

  it('reads a cleared field as the default', () => {
    expect(decimalIn(0, 1)('')).toBeNull();
    expect(decimalIn(0, 1)('0.333')).toBe(0.33);
    expect(decimalIn(0, 1)('2')).toBeUndefined();
  });
});
