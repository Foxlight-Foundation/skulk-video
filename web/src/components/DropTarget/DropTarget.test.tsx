import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { DropTarget } from './DropTarget';

describe('DropTarget', () => {
  it('lights while a drag hovers and hands the dropped files over', () => {
    const onDrop = vi.fn();
    renderWithTheme(<DropTarget data-testid="drop" title="Drop files here" hint="png · jpg" onDrop={onDrop} />);
    const target = screen.getByTestId('drop');
    expect(screen.getByText('png · jpg')).toHaveStyle({ fontFamily: theme.font.mono });
    fireEvent.dragOver(target);
    expect(target).toHaveAttribute('data-over', 'true');
    const file = new File(['x'], 'dawn.png', { type: 'image/png' });
    fireEvent.drop(target, { dataTransfer: { files: [file] } });
    expect(target).toHaveAttribute('data-over', 'false');
    expect(onDrop).toHaveBeenCalledWith([file]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is a button that opens the picker when one is offered', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    renderWithTheme(<DropTarget title="Drop files here" onDrop={() => undefined} onPick={onPick} />);
    const target = screen.getByRole('button', { name: 'Drop files here' });
    await user.click(target);
    target.focus();
    await user.keyboard('{Enter}');
    expect(onPick).toHaveBeenCalledTimes(2);
  });
});
