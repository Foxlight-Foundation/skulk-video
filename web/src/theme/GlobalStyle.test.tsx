import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../test/render';
import { GlobalStyle } from './GlobalStyle';

/** Every rule styled-components has written to the page. */
const pageCss = (): string =>
  Array.from(document.querySelectorAll('style'))
    .map((style) => style.textContent)
    .join('\n');

describe('GlobalStyle', () => {
  it('stops every animation and transition under reduced motion', () => {
    renderWithTheme(<GlobalStyle />);
    const css = pageCss();
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('animation-iteration-count:1!important');
    expect(css).toContain('transition-duration:0.01ms!important');
  });
});
