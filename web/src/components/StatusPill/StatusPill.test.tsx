import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { StatusPill } from './StatusPill';

describe('StatusPill', () => {
  it('is queued by default, with a still dot', () => {
    const { getByTestId } = renderWithTheme(<StatusPill data-testid="pill" />);
    const pill = getByTestId('pill');
    expect(pill).toHaveTextContent('queued');
    expect(pill).toHaveStyle({ color: theme.color.status.queued, textTransform: 'uppercase' });
    expect(pill.querySelector('[data-pulse]')).toBeNull();
  });

  it('pulses amber while running, on the live fill and border', () => {
    const { getByTestId } = renderWithTheme(<StatusPill data-testid="pill" status="running" />);
    const pill = getByTestId('pill');
    expect(pill).toHaveStyle({
      color: theme.color.status.running,
      borderColor: theme.color.line.live,
      backgroundColor: theme.color.fill.live,
    });
    expect(pill.querySelector('[data-pulse]')).not.toBeNull();
  });

  it('shows a label instead of the word and the danger line when failed', () => {
    const { getByTestId } = renderWithTheme(
      <StatusPill data-testid="pill" status="failed" label="failed · oom" />,
    );
    const pill = getByTestId('pill');
    expect(pill).toHaveTextContent('failed · oom');
    expect(pill).toHaveStyle({ borderColor: theme.color.line.danger, color: theme.color.status.failed });
  });

  it('has no dot when resident, and can be told not to pulse', () => {
    const { getByTestId } = renderWithTheme(
      <>
        <StatusPill data-testid="resident" status="resident" label="H3 resident" />
        <StatusPill data-testid="quiet" status="running" live={false} />
      </>,
    );
    expect(getByTestId('resident').querySelector('span')).toBeNull();
    expect(getByTestId('quiet').querySelector('[data-pulse]')).toBeNull();
  });
});
