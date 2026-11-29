import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { DiffSection, Ins } from './DiffSection';

describe('DiffSection', () => {
  it('offers Accept and Keep mine while pending and marks insertions', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    const onKeep = vi.fn();
    renderWithTheme(
      <DiffSection name="integrated_multimodal_description" onAccept={onAccept} onKeep={onKeep}>
        <Ins>[Shot 1] cinematic</Ins> a red fox
      </DiffSection>,
    );
    expect(screen.getByText('integrated_multimodal_description')).toHaveStyle({ color: theme.color.starlight });
    expect(document.querySelector('[data-ins]')).toHaveTextContent('[Shot 1] cinematic');
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onKeep).toHaveBeenCalledTimes(1);
  });

  it('offers only the choices that have handlers while pending', () => {
    renderWithTheme(
      <DiffSection name="camera" onKeep={() => undefined}>
        static
      </DiffSection>,
    );
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeInTheDocument();
  });

  it('reads accepted with no actions', () => {
    renderWithTheme(
      <DiffSection name="overall_soundscape" state="accepted">
        wind
      </DiffSection>,
    );
    expect(screen.getByText('✓ accepted')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('strikes a flagged section through in amber with drop and keep', async () => {
    const user = userEvent.setup();
    const onDrop = vi.fn();
    renderWithTheme(
      <DiffSection data-testid="section" name="non_diegetic_music" state="flagged" note='added · you said "no music"' onDrop={onDrop}>
        An ambient pad.
      </DiffSection>,
    );
    expect(screen.getByTestId('section')).toHaveStyle({ borderColor: theme.color.line.live });
    expect(screen.getByText('An ambient pad.')).toHaveStyle({ textDecoration: 'line-through' });
    expect(screen.getByText('added · you said "no music"')).toHaveStyle({ color: theme.color.foxlight });
    await user.click(screen.getByRole('button', { name: 'Drop section' }));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull();
  });
});
