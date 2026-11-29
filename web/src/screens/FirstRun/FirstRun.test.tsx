import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { FirstRun } from './FirstRun';

describe('FirstRun', () => {
  it('shows the empty surface, disabled actions, the fleet, and fills the prompt from a suggestion', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    const onWrite = vi.fn();
    const onFleetDetails = vi.fn();
    renderWithTheme(<FirstRun onPick={onPick} onWrite={onWrite} fleetTitle="Fleet ready" fleetSummary="kite6 · idle" onFleetDetails={onFleetDetails} renderHost="kite6" />);
    expect(screen.getByRole('textbox', { name: 'Prompt' })).toHaveValue('');
    // Writing on the surface is the other way in.
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'F');
    expect(onWrite).toHaveBeenCalledWith('F');
    // An input method's composition is held here until it ends, so the node
    // it is bound to is not replaced under it.
    const area = screen.getByRole('textbox', { name: 'Prompt' });
    fireEvent.compositionStart(area);
    fireEvent.change(area, { target: { value: '狐' } });
    expect(onWrite).toHaveBeenCalledTimes(1);
    expect(area).toHaveValue('狐');
    fireEvent.compositionEnd(area);
    expect(onWrite).toHaveBeenLastCalledWith('狐');
    expect(screen.getByRole('button', { name: 'Render' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Plan' })).toBeDisabled();
    expect(screen.getByText('write something to render')).toBeInTheDocument();
    expect(screen.getByText('Nothing rendered yet')).toBeInTheDocument();
    expect(screen.getByText(/Renders run on kite6 with MiniMax H3/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /A fox crossing fresh snow at dawn/ }));
    expect(onPick).toHaveBeenCalledWith('A fox crossing fresh snow at dawn');
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(onFleetDetails).toHaveBeenCalledTimes(1);
  });
  it('hands each attachment chip to compose with its role, in the family\'s words', async () => {
    const user = userEvent.setup();
    const onAttach = vi.fn();
    const { unmount } = renderWithTheme(<FirstRun onPick={vi.fn()} onWrite={vi.fn()} onAttach={onAttach} fleetTitle="Fleet ready" fleetSummary="kite6 · idle" />);
    await user.click(screen.getByRole('button', { name: '+ start frame' }));
    await user.click(screen.getByRole('button', { name: '+ audio reference' }));
    expect(onAttach.mock.calls).toEqual([['first_frame'], ['reference']]);
    unmount();
    // On an LTX card sound is source audio, offered only when the card takes it.
    const ltx = { model: 'ltx', family: 'ltx-2.5', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 5, fps: 24 };
    const { unmount: again } = renderWithTheme(<FirstRun onPick={vi.fn()} onWrite={vi.fn()} fleetTitle="Fleet ready" fleetSummary="kite6 · idle" engine={{ ...ltx, audio_conditioning: true }} />);
    expect(screen.getByRole('button', { name: '+ source audio' })).toBeInTheDocument();
    again();
    renderWithTheme(<FirstRun onPick={vi.fn()} onWrite={vi.fn()} fleetTitle="Fleet ready" fleetSummary="kite6 · idle" engine={ltx} />);
    expect(screen.queryByRole('button', { name: /^\+ (source audio|audio reference)$/ })).toBeNull();
  });
});
