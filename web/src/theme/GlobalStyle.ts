import { createGlobalStyle } from 'styled-components';
import { fontFaces } from './fonts';

/**
 * Page-level defaults from the design system: the void with its single
 * radial glow, body type at reading size, the two typefaces, no stray
 * margins. Everything else is a component's own business.
 */
export const GlobalStyle = createGlobalStyle`
  ${fontFaces}
  *, *::before, *::after { box-sizing: border-box; }
  html, body, #root { min-height: 100%; }
  body {
    margin: 0;
    background: ${({ theme }) => theme.color.gradient.pageGlow}, ${({ theme }) => theme.color.surface.page};
    color: ${({ theme }) => theme.color.text.body};
    font-family: ${({ theme }) => theme.font.sans};
    font-size: ${({ theme }) => theme.font.size.body};
    line-height: ${({ theme }) => theme.font.lineHeight.body};
    -webkit-font-smoothing: antialiased;
  }
  ::selection {
    background: ${({ theme }) => theme.color.fill.liveStrong};
  }
  /* The three motions the design allows (live dot, progress sweep, wire
     flow) and every transition stop for anyone who asked for less motion;
     a sweeping bar then reads as a static fill. */
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
`;
