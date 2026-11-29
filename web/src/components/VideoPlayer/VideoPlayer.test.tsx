import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { clock } from './clock';
import { VideoPlayer } from './VideoPlayer';

const surfer = { on: vi.fn(), destroy: vi.fn() };
const create = vi.fn((options: Record<string, unknown>) => ({ ...surfer, options }));
vi.mock('wavesurfer.js', () => ({ default: { create: (options: Record<string, unknown>) => create(options) } }));

/** The stage's own video element. */
const clipOf = (testId: string): HTMLVideoElement => screen.getByTestId(testId).querySelector('video') as HTMLVideoElement;

describe('VideoPlayer', () => {
  it('formats the clock', () => {
    expect(clock(0)).toBe('0:00.00');
    expect(clock(1.69)).toBe('0:01.69');
    expect(clock(64.5)).toBe('1:04.50');
    expect(clock(59.999)).toBe('1:00.00');
    expect(clock(119.996)).toBe('2:00.00');
    expect(clock(-1)).toBe('0:00.00');
  });

  it('shows the poster chrome without a clip and the loop toggle', async () => {
    const user = userEvent.setup();
    const onLoopChange = vi.fn();
    renderWithTheme(<VideoPlayer resolution="1344×768 · 24 FPS" aria-label="Take 1" onLoopChange={onLoopChange} />);
    expect(screen.getByRole('group', { name: 'Take 1' })).toBeInTheDocument();
    expect(screen.getByText('1344×768 · 24 FPS')).toBeInTheDocument();
    expect(screen.getByText('FR 0')).toBeInTheDocument();
    // The transport is the library's; without a clip it is stilled.
    expect(await screen.findByRole('button', { name: /play/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /mute/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /fullscreen/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous frame' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next frame' })).toBeDisabled();
    const loop = screen.getByRole('button', { name: 'Loop' });
    expect(loop).toHaveAttribute('aria-pressed', 'false');
    await user.click(loop);
    expect(onLoopChange).toHaveBeenCalledWith(true);
  });

  it('zeroes the clock and stills the chrome when the source goes away', async () => {
    const { rerender } = renderWithTheme(<VideoPlayer data-testid="player" src="/media/renders/take1.mp4" aria-label="Take 1" />);
    rerender(<VideoPlayer data-testid="player" aria-label="Take 1" />);
    expect(screen.getByText('0:00.00')).toBeInTheDocument();
    expect(screen.getByText('FR 0')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /play/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Loop' })).toBeDisabled();
    expect(clipOf('player')).not.toHaveAttribute('src');
  });

  it('takes the frame of the render, widescreen by default', () => {
    const { rerender } = renderWithTheme(<VideoPlayer data-testid="player" aria-label="Take 1" />);
    expect(screen.getByTestId('player')).toHaveAttribute('data-aspect', '16:9');
    rerender(<VideoPlayer data-testid="player" aspect="9:16" aria-label="Take 1" />);
    expect(screen.getByTestId('player')).toHaveAttribute('data-aspect', '9:16');
    rerender(<VideoPlayer data-testid="player" aspect={{ width: 1344, height: 768 }} aria-label="Take 1" />);
    expect(screen.getByTestId('player')).toHaveAttribute('data-aspect', '1344:768');
  });

  it('mounts the clip with the transport live and steps a frame at a time', async () => {
    const user = userEvent.setup();
    renderWithTheme(<VideoPlayer data-testid="player" src="/media/renders/take1.mp4" fps={10} aria-label="Take 1" />);
    expect(await screen.findByRole('button', { name: /play/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /fullscreen/i })).toBeEnabled();
    expect(clipOf('player')).toHaveAttribute('src', '/media/renders/take1.mp4');
    await user.click(screen.getByRole('button', { name: 'Next frame' }));
    expect(clipOf('player').currentTime).toBeCloseTo(0.1);
    expect(screen.getByText('FR 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next frame' }));
    expect(screen.getByText('FR 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Previous frame' }));
    expect(screen.getByText('FR 1')).toBeInTheDocument();
  });

  it('lets the arrows step a frame, since the library arrows are switched off', () => {
    renderWithTheme(<VideoPlayer data-testid="player" src="/media/renders/take1.mp4" fps={10} />);
    const stage = screen.getByTestId('player');
    expect(stage.querySelector('media-controller')).toHaveAttribute('hotkeys', 'noarrowleft noarrowright');
    // The chrome never hides: the controller marks the user inactive at
    // mount and its hiding rule exempts slotted children carrying this
    // attribute, so every chrome child carries it.
    expect(stage.querySelector('media-controller')).toHaveAttribute('noautohide');
    const children = Array.from(stage.querySelectorAll('media-controller > :not([slot="media"])'));
    expect(children.length).toBeGreaterThan(0);
    for (const child of children) {
      expect(child).toHaveAttribute('noautohide');
    }
    fireEvent.keyDown(stage, { key: 'ArrowRight' });
    expect(screen.getByText('FR 1')).toBeInTheDocument();
    fireEvent.keyDown(stage, { key: 'ArrowLeft' });
    expect(screen.getByText('FR 0')).toBeInTheDocument();
    // On the level or the position, the arrows belong to the range.
    for (const range of ['media-volume-range', 'media-time-range']) {
      fireEvent.keyDown(stage.querySelector(range) as Element, { key: 'ArrowRight' });
      expect(screen.getByText('FR 0')).toBeInTheDocument();
    }
  });

  it('mutes through the chrome and shows the channel mark', async () => {
    const user = userEvent.setup();
    renderWithTheme(<VideoPlayer data-testid="player" src="http://127.0.0.1:1/clip.mp4" channels={2} />);
    expect(screen.getByLabelText('Stereo')).toHaveTextContent('2CH');
    const element = clipOf('player');
    await user.click(screen.getByRole('button', { name: /mute/i }));
    expect(element.muted).toBe(true);
    await user.click(screen.getByRole('button', { name: /mute/i }));
    expect(element.muted).toBe(false);
  });

  it('says nothing about audio when the render reported none', () => {
    renderWithTheme(<VideoPlayer data-testid="silent" src="http://127.0.0.1:1/clip.mp4" channels={0} />);
    expect(screen.queryByLabelText(/channel audio|Stereo/)).toBeNull();
    expect(screen.queryByText(/CH$/)).toBeNull();
  });

  it('puts the poster on the clip element, so full size keeps the frame whole', () => {
    renderWithTheme(<VideoPlayer data-testid="player" src="http://127.0.0.1:1/clip.mp4" poster="http://127.0.0.1:1/clip.jpg" />);
    // The still is the clip element's own poster, letterboxed like the clip;
    // it is not painted across the stage behind it.
    expect(clipOf('player')).toHaveAttribute('poster', 'http://127.0.0.1:1/clip.jpg');
    expect(screen.getByTestId('player').style.backgroundImage).toBe('');
  });

  it('draws the waveform from the clip element and tears it down with the clip', () => {
    // The decoder is the browser's; a test renderer has none, so one is declared.
    vi.stubGlobal('AudioContext', class { state = 'suspended'; });
    create.mockClear();
    surfer.destroy.mockClear();
    const { rerender, unmount } = renderWithTheme(<VideoPlayer data-testid="player" waveform src="http://127.0.0.1:1/one.mp4" />);
    expect(screen.getByLabelText('Waveform')).toBeInTheDocument();
    expect(create).toHaveBeenCalledTimes(1);
    const options = create.mock.calls[0]?.[0];
    expect(options?.media).toBe(clipOf('player'));
    expect(options?.interact).toBe(true);
    expect(options?.container).toBe(screen.getByTestId('player-wave'));
    // A new clip is a new waveform; the old one is destroyed first.
    rerender(<VideoPlayer data-testid="player" waveform src="http://127.0.0.1:1/two.mp4" />);
    expect(surfer.destroy).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(2);
    // No sound to draw: no strip, and nothing created.
    rerender(<VideoPlayer data-testid="player" src="http://127.0.0.1:1/two.mp4" />);
    expect(screen.queryByLabelText('Waveform')).toBeNull();
    expect(surfer.destroy).toHaveBeenCalledTimes(2);
    unmount();
    vi.unstubAllGlobals();
  });

  it('starts the clip only when it was opened to play it', () => {
    const play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, 'play', { value: play, configurable: true, writable: true });
    renderWithTheme(<VideoPlayer src="http://127.0.0.1:1/one.mp4" />);
    expect(play).not.toHaveBeenCalled();
    renderWithTheme(<VideoPlayer autoPlay src="http://127.0.0.1:1/two.mp4" />);
    expect(play).toHaveBeenCalledTimes(1);
  });
});
