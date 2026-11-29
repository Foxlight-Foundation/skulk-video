import styled, { css } from 'styled-components';
import type { AppShellProps } from './AppShell.types';

// A column, so the legal line rests beneath the body at the window's foot
// on a short page and after the content on a long one.
const Root = styled.div<{ $glow: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background: ${({ theme }) => theme.color.surface.page};
  color: ${({ theme }) => theme.color.text.heading};
  font-family: ${({ theme }) => theme.font.sans};
  ${({ $glow, theme }) =>
    $glow &&
    css`
      &::before {
        content: '';
        position: absolute;
        inset: 0;
        background: ${theme.color.gradient.pageGlow};
        pointer-events: none;
      }
    `}
`;

/*
 * The bar keeps its place at the top of the window and the body scrolls
 * under it, so the navigation and the fleet word are never scrolled away.
 * The backdrop is the page's own colour, most of the way opaque, with a
 * blur, so what slides beneath reads as beneath.
 */
const Bar = styled.div`
  position: sticky;
  top: 0;
  z-index: 3;
  background: rgba(7, 10, 20, 0.86);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
`;

const Body = styled.main`
  position: relative;
  flex: 1 0 auto;
`;

/** The page: the void with its one glow, the top bar above, the body, the legal line beneath. */
export const AppShell = ({ glow = true, bar, footer, children, 'data-testid': testId }: AppShellProps) => (
  <Root $glow={glow} data-testid={testId} data-glow={glow}>
    {bar !== undefined && <Bar>{bar}</Bar>}
    <Body>{children}</Body>
    {footer}
  </Root>
);
