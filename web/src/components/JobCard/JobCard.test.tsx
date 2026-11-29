import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { JobCard } from './JobCard';

describe('JobCard', () => {
  it('shows a running job with its stage, timing, progress and Cancel', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderWithTheme(
      <JobCard
        data-testid="job"
        title="Shot 01 · take 2"
        stage="sampling · step 2 of 4"
        pct={30}
        elapsed="18 s"
        eta="about 4 min left"
        host="kite6"
        next="queued next: take 3 (seed auto)"
        onCancel={onCancel}
      />,
    );
    const card = screen.getByTestId('job');
    expect(card).toHaveStyle({ borderColor: theme.color.line.live });
    expect(screen.getByText('18 s · about 4 min left · kite6')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Shot 01 · take 2 progress' })).toHaveAttribute('aria-valuenow', '30');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows a failed job in red with its reason and a retry action', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    renderWithTheme(
      <JobCard data-testid="job" title="Shot 02" status="failed" stage="failed · oom" retryLabel="Retry with 4 steps" onRetry={onRetry} />,
    );
    expect(screen.getByTestId('job')).toHaveStyle({ borderColor: theme.color.line.danger });
    expect(screen.getByText('failed · oom')).toHaveStyle({ color: theme.color.danger });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Retry with 4 steps' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('offers no Cancel or Retry without their handlers', () => {
    const { rerender } = renderWithTheme(<JobCard title="Shot 01" />);
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<JobCard title="Shot 01" status="failed" stage="failed · oom" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows a queued job quietly, with no progress or actions', () => {
    renderWithTheme(<JobCard data-testid="job" title="Shot 01 · take 3" status="queued" stage="queued" />);
    expect(screen.getByTestId('job')).toHaveStyle({ borderColor: theme.color.line.card });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('lets a queued job be cancelled when a handler is given', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderWithTheme(<JobCard title="Shot 03" status="queued" stage="queued · position 2" onCancel={onCancel} />);
    expect(screen.queryByRole('progressbar')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
