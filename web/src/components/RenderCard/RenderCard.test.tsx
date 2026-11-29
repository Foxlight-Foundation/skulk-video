import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { RenderCard } from './RenderCard';

describe('RenderCard', () => {
  it('is a hero with the corner tag, play, facts and actions', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onSameSeed = vi.fn();
    renderWithTheme(<RenderCard title="A red fox" tag="TAKE 1 · 4.46 s" meta="768² · seed 7" onOpen={onOpen} onSameSeed={onSameSeed} />);
    expect(screen.getByText('TAKE 1 · 4.46 s')).toHaveStyle({ color: theme.color.starlight });
    // The facts hold one line; the actions move beneath them when the rail is narrow.
    expect(screen.getByText('768² · seed 7')).toHaveStyle({ fontFamily: theme.font.mono, whiteSpace: 'nowrap' });
    expect(screen.getByRole('button', { name: 'Same seed' })).toHaveStyle({ whiteSpace: 'nowrap' });
    await user.click(screen.getByRole('button', { name: 'Play A red fox' }));
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Same seed' }));
    expect(onSameSeed).toHaveBeenCalledTimes(1);
  });

  it('deletes from the hero and from a tile corner, asked once, and never while running', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderWithTheme(<RenderCard title="A red fox" onDelete={onDelete} />);
    await user.click(screen.getByRole('button', { name: 'Delete A red fox' }));
    expect(onDelete).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete A red fox for good' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    // A tile keeps its open control and gains a corner that deletes.
    rerender(<RenderCard size="sm" title="Night harbour" onOpen={vi.fn()} onDelete={onDelete} />);
    expect(screen.getByRole('button', { name: 'Open Night harbour' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete Night harbour' }));
    await user.click(screen.getByRole('button', { name: 'Delete Night harbour for good' }));
    expect(onDelete).toHaveBeenCalledTimes(2);
    // Nothing to delete yet while it renders.
    rerender(<RenderCard size="sm" title="Night harbour" status="running" onDelete={onDelete} />);
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });

  it('is a compact tile with a mono caption and no actions', () => {
    renderWithTheme(<RenderCard data-testid="tile" size="sm" title="Night harbour · 6 s" />);
    expect(screen.getByText('Night harbour · 6 s')).toHaveStyle({ fontFamily: theme.font.mono, whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('tile')).toHaveStyle({ borderRadius: theme.radius.xl });
  });

  it('shows a real still clean, in the page\'s own dark, and dresses only the placeholder', () => {
    const { container, unmount } = renderWithTheme(<RenderCard data-testid="tile" size="sm" title="A red fox" thumbnail="http://127.0.0.1:1/still.jpg" />);
    const frame = screen.getByTestId('tile').firstElementChild;
    expect(frame).toHaveStyle({ backgroundColor: theme.color.surface.page });
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0);
    unmount();
    const placeholder = renderWithTheme(<RenderCard size="sm" title="A red fox" />);
    expect(placeholder.container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
  });

  it('takes the frame of the render, widescreen by default', () => {
    const { rerender } = renderWithTheme(<RenderCard data-testid="card" title="A red fox" />);
    expect(screen.getByTestId('card')).toHaveAttribute('data-aspect', '16:9');
    rerender(<RenderCard data-testid="card" title="A red fox" aspect="1:1" />);
    expect(screen.getByTestId('card')).toHaveAttribute('data-aspect', '1:1');
    rerender(<RenderCard data-testid="card" title="A red fox" aspect={{ width: 768, height: 1344 }} />);
    expect(screen.getByTestId('card')).toHaveAttribute('data-aspect', '768:1344');
  });

  it('offers no play or open control on a hero without a handler', () => {
    renderWithTheme(<RenderCard title="A red fox" meta="768² · seed 7" onSameSeed={() => undefined} />);
    expect(screen.queryByRole('button', { name: 'Play A red fox' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Same seed' })).toBeInTheDocument();
  });

  it('opens from a compact tile when a handler is supplied', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderWithTheme(<RenderCard size="sm" title="Night harbour · 6 s" onOpen={onOpen} />);
    const open = screen.getByRole('button', { name: 'Open Night harbour · 6 s' });
    await user.click(open);
    open.focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('shows a running take quietly with the live word and no actions', () => {
    renderWithTheme(<RenderCard data-testid="card" status="running" title="Shot 01 · take 3" meta="sampling" onOpen={() => undefined} onSameSeed={() => undefined} />);
    expect(screen.getByTestId('card')).toHaveStyle({ borderColor: theme.color.line.live });
    expect(screen.getByText('rendering')).toHaveStyle({ color: theme.color.foxlight });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('sampling')).toBeInTheDocument();
  });

  it('offers Same seed but nothing to open on a failed hero', () => {
    renderWithTheme(<RenderCard status="failed" title="A red fox" meta="768² · seed 7" onOpen={() => undefined} onSameSeed={() => undefined} />);
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Play A red fox' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Same seed' })).toBeInTheDocument();
  });

  it('shows a failure on the raised surface behind the danger line', () => {
    renderWithTheme(<RenderCard data-testid="tile" size="sm" status="failed" failure="failed · oom" title="Rain street" onOpen={() => undefined} />);
    // A failed tile still opens its take, where the reason is read in full.
    expect(screen.getByRole('button', { name: 'Open Rain street' })).toBeInTheDocument();
    expect(screen.getByTestId('tile')).toHaveStyle({ borderColor: theme.color.line.danger });
    expect(screen.getByText('failed · oom')).toHaveStyle({ color: theme.color.danger });
  });

  it('shows a running tile with its stage, progress and estimate', () => {
    renderWithTheme(<RenderCard size="sm" status="running" title="take 5 · seed auto" stage="sampling · step 2 of 4" pct={30} eta="~4 min" />);
    expect(screen.getByText('sampling · step 2 of 4')).toHaveStyle({ color: theme.color.foxlight });
    expect(screen.getByRole('progressbar', { name: 'take 5 · seed auto progress' })).toHaveAttribute('aria-valuenow', '30');
    expect(screen.getByText('~4 min')).toHaveStyle({ color: theme.color.foxlight });
  });

  it('tags the best take in amber', () => {
    renderWithTheme(<RenderCard size="sm" title="take 4" starred />);
    expect(screen.getByText('★ best')).toHaveStyle({ color: theme.color.foxlight });
  });

  it('plays the clip in place when it has one, and still opens the take', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, 'play', { value: play, configurable: true, writable: true });
    renderWithTheme(<RenderCard data-testid="hero" title="Rain street" src="http://127.0.0.1:1/clip.mp4" channels={2} onOpen={onOpen} />);
    await user.click(screen.getByRole('button', { name: 'Play Rain street' }));
    expect(onOpen).not.toHaveBeenCalled();
    // The card becomes the player, with its own transport, and the clip runs:
    // the click that opened it is the gesture that starts it.
    const element = screen.getByTestId('hero').querySelector('video');
    expect(element).not.toBeNull();
    expect(play).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /mute/i })).toBeInTheDocument();
  });

  it('opens the take from play when there is no clip to show', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderWithTheme(<RenderCard title="Rain street" onOpen={onOpen} />);
    await user.click(screen.getByRole('button', { name: 'Play Rain street' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('waits to be played again when a newer take takes the hero place', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithTheme(<RenderCard data-testid="hero" title="Rain street" src="http://127.0.0.1:1/one.mp4" />);
    await user.click(screen.getByRole('button', { name: 'Play Rain street' }));
    expect(screen.getByTestId('hero').querySelector('video')).not.toBeNull();
    rerender(<RenderCard data-testid="hero" title="Snow field" src="http://127.0.0.1:1/two.mp4" />);
    expect(screen.getByTestId('hero').querySelector('video')).toBeNull();
    expect(screen.getByRole('button', { name: 'Play Snow field' })).toBeInTheDocument();
  });
});
