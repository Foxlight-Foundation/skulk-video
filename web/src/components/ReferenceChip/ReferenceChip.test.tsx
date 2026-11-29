import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { AddReference, ReferenceChip } from './ReferenceChip';

describe('ReferenceChip', () => {
  it('names the asset, its role, and removes on request', async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    renderWithTheme(<ReferenceChip name="keyframe_dawn.png" role="start" onRemove={onRemove} />);
    expect(screen.getByText('keyframe_dawn.png')).toBeInTheDocument();
    expect(screen.getByText('start')).toHaveStyle({ textTransform: 'uppercase' });
    await user.click(screen.getByRole('button', { name: 'Remove keyframe_dawn.png' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('has no remove without a handler and shows an image thumbnail when given', () => {
    renderWithTheme(<ReferenceChip data-testid="chip" name="mid.png" thumbnail="/media/assets/abc" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect((screen.getByTestId('chip').querySelector('span') as HTMLElement).style.backgroundImage).toContain('/media/assets/abc');
  });

  it('offers the dashed add affordance', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(<AddReference onClick={onClick} />);
    await user.click(screen.getByRole('button', { name: '+ reference' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
