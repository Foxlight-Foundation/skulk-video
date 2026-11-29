import styled from 'styled-components';
import type { CrumbsProps } from './Crumbs.types';

const Root = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
`;

const Trail = styled.ol`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: ${({ theme }) => theme.font.size.body};
  color: ${({ theme }) => theme.color.text.muted};
`;

const Item = styled.li`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  &::after {
    content: '›';
  }
  &:last-child::after {
    content: none;
  }
`;

const Link = styled.button`
  border: 0;
  padding: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.color.text.body};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

const Current = styled.span`
  color: ${({ theme }) => theme.color.text.heading};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
`;

/**
 * The trail of a detail view in the top bar, with the current page last. The
 * top bar's crumbs slot is the one Breadcrumbs landmark; this is its content.
 */
export const Crumbs = ({ items, badge, 'data-testid': testId }: CrumbsProps) => (
  <Root data-testid={testId}>
    <Trail>
      {items.map((item, index) => {
        const last = index === items.length - 1;
        return (
          <Item key={`${String(index)}-${item.label}`}>
            {last ? (
              <Current aria-current="page">{item.label}</Current>
            ) : item.onClick !== undefined ? (
              <Link type="button" onClick={item.onClick}>
                {item.label}
              </Link>
            ) : (
              <span>{item.label}</span>
            )}
          </Item>
        );
      })}
    </Trail>
    {badge}
  </Root>
);
