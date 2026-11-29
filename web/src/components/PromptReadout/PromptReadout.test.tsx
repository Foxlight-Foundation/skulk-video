import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { PromptReadout } from './PromptReadout';

describe('PromptReadout', () => {
  it('reads each section with its key in starlight and copies on request', async () => {
    const user = userEvent.setup();
    const onCopy = vi.fn();
    renderWithTheme(<PromptReadout sections={[{ key: 'overall_soundscape', text: 'Distant birdsong.' }]} onCopy={onCopy} />);
    expect(screen.getByText('overall_soundscape')).toHaveStyle({ color: theme.color.starlight });
    expect(screen.getByText('Distant birdsong.')).toHaveStyle({ fontFamily: theme.font.mono });
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it('has no copy control without a handler', () => {
    renderWithTheme(<PromptReadout sections={[{ key: 'k', text: 't' }]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
