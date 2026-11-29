import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { FollowEditor } from './FollowEditor';
import type { FollowEditorProps } from './FollowEditor.types';

const props = (over: Partial<FollowEditorProps> = {}): FollowEditorProps => ({
  clip: { sha256: 'a'.repeat(64), label: 'dancer.mp4', kind: 'video' },
  choices: [
    { sha256: 'a'.repeat(64), label: 'dancer.mp4', kind: 'video' },
    { sha256: 'b'.repeat(64), label: 'pose.png', kind: 'image' },
  ],
  onClip: vi.fn(),
  onRemove: vi.fn(),
  kinds: ['pose', 'depth', 'edges'],
  kind: null,
  defaultKind: 'pose',
  onKind: vi.fn(),
  strength: null,
  defaultStrength: 1,
  strengthBounds: [0, 10],
  onStrength: vi.fn(),
  start: null,
  end: null,
  defaultWindow: [0, 1],
  onWindow: vi.fn(),
  ...over,
});

describe('FollowEditor', () => {
  it('starts every value at the card default and says so', () => {
    renderWithTheme(<FollowEditor {...props()} />);
    expect(within(screen.getByRole('group', { name: 'Follows' })).getByRole('radio', { name: 'Pose' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Follow strength' })).toHaveAttribute('placeholder', '1');
    expect(screen.getByText('card default')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Follow from' })).toHaveAttribute('placeholder', '0');
    expect(screen.getByRole('textbox', { name: 'Follow until' })).toHaveAttribute('placeholder', '1');
  });

  it('sets a kind, and choosing the default again clears it', async () => {
    const user = userEvent.setup();
    const onKind = vi.fn();
    renderWithTheme(<FollowEditor {...props({ onKind, kind: 'depth' })} />);
    const group = screen.getByRole('group', { name: 'Follows' });
    await user.click(within(group).getByText('Edges'));
    expect(onKind).toHaveBeenLastCalledWith('edges');
    await user.click(within(group).getByText('Pose'));
    expect(onKind).toHaveBeenLastCalledWith(null);
  });

  it('chooses another clip and stops following', async () => {
    const user = userEvent.setup();
    const onClip = vi.fn();
    const onRemove = vi.fn();
    renderWithTheme(<FollowEditor {...props({ onClip, onRemove })} />);
    await user.click(screen.getByRole('button', { name: 'Clip to follow' }));
    await user.click(screen.getByRole('button', { name: /pose\.png/ }));
    expect(onClip).toHaveBeenCalledWith('b'.repeat(64));
    await user.click(screen.getByRole('button', { name: 'Stop following' }));
    expect(onRemove).toHaveBeenCalled();
  });

  it('refuses a window that stops before it starts', () => {
    renderWithTheme(<FollowEditor {...props({ start: 0.8, end: 0.2 })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('It must start before it stops.');
  });

  it('says plainly when the card derives no guide', () => {
    renderWithTheme(<FollowEditor {...props({ kinds: [] })} />);
    expect(screen.getByText(/derives no guide/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Follows' })).not.toBeInTheDocument();
  });
});
