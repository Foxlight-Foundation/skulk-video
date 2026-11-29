import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../../api/instance';
import type { StudioClient } from '../../api';
import { useNoticeStore, useReadinessStore } from '../../state';
import { renderWithTheme } from '../../test/render';
import { Settings } from './Settings';

describe('Settings', () => {
  const noticeText = vi.fn();
  beforeEach(() => {
    // Each test counts its own notice reads.
    noticeText.mockClear();
    useNoticeStore.setState({ text: null, loading: false, error: null });
    useReadinessStore.setState({
      unreachable: false,
      report: {
        ready: true,
        api_reachable: true,
        default_model: 'minimax/h3-int8',
        video_models: ['minimax/h3-int8', 'minimax/h3-bf16', 'other/video-x'],
        clip_seconds: [4, 15],
        lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['minimax/h3-int8'] }, { node: 'kite5', backends: ['comfy-rocm'] }],
      },
    });
    noticeText.mockResolvedValue('Skulk Video Studio\n\nMiniMax H3 is distributed under the MiniMax Model License.\n\nPowered by MiniMax H3.');
    setClient({ media: { noticeText } } as unknown as StudioClient);
  });
  afterEach(() => {
    setClient(null);
  });

  it('opens on License when sent there, as the footer link does for a card without a license page', async () => {
    renderWithTheme(<Settings initialSection="license" />);
    expect(screen.getByRole('heading', { name: 'License' })).toBeInTheDocument();
    expect(await screen.findByText(/MiniMax Model License/)).toBeInTheDocument();
    expect(noticeText).toHaveBeenCalled();
  });

  it('lists the cards with where they are resident, the fleet, and the license from the child', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Settings />);
    expect(screen.getByRole('heading', { name: 'Models' })).toBeInTheDocument();
    expect(screen.getByText('MiniMax H3 int8')).toBeInTheDocument();
    expect(screen.getByText('MiniMax H3 bf16')).toBeInTheDocument();
    // A card that is not H3 keeps its id and wears no H3 badge.
    expect(screen.getAllByText('other/video-x')).toHaveLength(2);
    expect(screen.getAllByText('H3')).toHaveLength(2);
    expect(screen.getByText('default')).toBeInTheDocument();
    expect(screen.getByText('resident on kite6')).toBeInTheDocument();
    expect(screen.getAllByText('not placed')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Fleet' }));
    expect(screen.getByRole('dialog', { name: 'Fleet' })).toHaveTextContent('kite5');
    expect(screen.getByText('4 to 15 s')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'License' }));
    expect(await screen.findByText(/MiniMax Model License/)).toBeInTheDocument();
    expect(noticeText).toHaveBeenCalledTimes(1);
  });

  it('names a card this release cannot read instead of offering it', () => {
    const report = useReadinessStore.getState().report;
    useReadinessStore.setState({ report: report && { ...report, unreadable_models: ['lightricks/ltx-next'] } });
    renderWithTheme(<Settings />);
    expect(screen.getByText(/cannot read one video card in the catalog.*lightricks\/ltx-next.*update it from Plugins/)).toBeInTheDocument();
    expect(screen.queryByText('lightricks/ltx-next')).toBeNull();
  });

  it('says it is checking before the first answer and that Skulk is out of reach after one', () => {
    useReadinessStore.setState({ report: null, unreachable: false });
    const { unmount } = renderWithTheme(<Settings initialSection="models" />);
    expect(screen.getByText('Checking the fleet')).toBeInTheDocument();
    expect(screen.queryByText('No video card in the catalog')).toBeNull();
    unmount();
    useReadinessStore.setState({ report: null, unreachable: true });
    renderWithTheme(<Settings initialSection="fleet" />);
    expect(screen.getByText('The Studio cannot reach Skulk')).toBeInTheDocument();
  });
});
