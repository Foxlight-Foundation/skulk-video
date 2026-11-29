import styled from 'styled-components';
import { SkulkMark } from '../SkulkMark';
import type { TopBarProps } from './TopBar.types';

const Root = styled.header`
  height: ${({ theme }) => theme.layout.topbar};
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 28px;
  border-bottom: 1px solid ${({ theme }) => theme.color.line.card};
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
  @media (max-width: 900px) {
    max-width: 100vw;
    overflow-x: auto;
    gap: ${({ theme }) => theme.space[6]};
    & > div { flex-shrink: 0; }
  }
`;

const Left = styled.div`
  display: flex;
  align-items: center;
  gap: 26px;
`;

const Brand = styled.a`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  color: inherit;
  text-decoration: none;
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.sm};
  }
`;

const Mark = styled(SkulkMark)`
  /* The mark is white, like the wordmark beside it; the amber is for what
     is live on the page, not for the badge. */
  color: ${({ theme }) => theme.color.snow};
  filter: drop-shadow(0 0 8px rgba(232, 237, 247, 0.25));
`;

const Wordmark = styled.span`
  font-size: ${({ theme }) => theme.font.size.title};
  white-space: nowrap;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  letter-spacing: -0.01em;
  & > span {
    font-weight: ${({ theme }) => theme.font.weight.regular};
    color: ${({ theme }) => theme.color.starlight};
  }
`;

const Crumbs = styled.nav`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  font-size: ${({ theme }) => theme.font.size.body};
  color: ${({ theme }) => theme.color.text.muted};
`;

const Pills = styled.nav`
  display: flex;
  gap: 2px;
  background: ${({ theme }) => theme.color.fill.hover};
  border-radius: ${({ theme }) => theme.radius.pill};
  padding: 3px;
`;

const Pill = styled.button<{ $on: boolean }>`
  padding: 6px 14px;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 0;
  cursor: pointer;
  font-size: ${({ theme }) => theme.font.size.body};
  font-family: ${({ theme }) => theme.font.sans};
  font-weight: ${({ $on, theme }) => ($on ? theme.font.weight.semibold : theme.font.weight.regular)};
  background: ${({ $on, theme }) => ($on ? theme.color.surface.selected : 'transparent')};
  color: ${({ $on, theme }) => ($on ? theme.color.text.heading : theme.color.text.muted)};
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Right = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[6]};
`;

/** App header: the brand and its action, nav pills or breadcrumbs, and a right slot. */
export const TopBar = <Value extends string>({ action, tabs, active, onTab, crumbs, right, 'data-testid': testId }: TopBarProps<Value>) => (
  <Root data-testid={testId}>
    <Left>
      <Brand href="#" aria-label="Skulk Video Studio">
        <Mark />
        <Wordmark aria-hidden>
          Skulk <span>Video Studio</span>
        </Wordmark>
      </Brand>
      {action}
      {crumbs !== undefined ? (
        <Crumbs aria-label="Breadcrumbs">{crumbs}</Crumbs>
      ) : (
        tabs !== undefined && (
          <Pills aria-label="Sections">
            {tabs.map((tab) => (
              <Pill
                key={tab.value}
                type="button"
                aria-current={tab.value === active ? 'page' : undefined}
                $on={tab.value === active}
                disabled={onTab === undefined}
                onClick={() => {
                  onTab?.(tab.value);
                }}
              >
                {tab.label}
              </Pill>
            ))}
          </Pills>
        )
      )}
    </Left>
    <Right>{right}</Right>
  </Root>
);
