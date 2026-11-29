import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { theme } from '../../theme/theme';
import { PromptSurface } from './PromptSurface';

describe('PromptSurface', () => {
  it('writes at reading size in sans and reports changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithTheme(<PromptSurface value="" onChange={onChange} meta="draft saved" />);
    const area = screen.getByRole('textbox', { name: 'Prompt' });
    expect(area).toHaveStyle({ fontSize: theme.font.size.prompt, fontFamily: theme.font.sans, minHeight: '150px' });
    expect(screen.getByText('Shot 01 · untitled')).toHaveStyle({ textTransform: 'uppercase' });
    expect(screen.getByText('draft saved')).toBeInTheDocument();
    // Controlled with a fixed value, so each keystroke reports one character.
    await user.type(area, 'fox');
    expect(onChange.mock.calls).toEqual([['f'], ['o'], ['x']]);
  });

  it('focuses itself on request with the caret after the text', () => {
    renderWithTheme(<PromptSurface value="Fox" onChange={() => undefined} autoFocus />);
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Prompt' });
    expect(area).toHaveFocus();
    expect(area.selectionStart).toBe(3);
  });

  it('switches to mono for structured prompts and renders children beneath', () => {
    renderWithTheme(
      <PromptSurface value="integrated_multimodal_description: x" onChange={() => undefined} structured label="Shot 01 · refined">
        <span>chips</span>
      </PromptSurface>,
    );
    expect(screen.getByRole('textbox')).toHaveStyle({ fontFamily: theme.font.mono, fontSize: theme.font.size.bodySm });
    expect(screen.getByText('chips')).toBeInTheDocument();
  });
});
