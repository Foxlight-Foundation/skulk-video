import styled from 'styled-components';
import type { CardProps } from './Card.types';

const Root = styled.div<{
  $live: boolean;
  $raised: boolean;
  $radius: NonNullable<CardProps['radius']>;
  $padding: string;
}>`
  position: relative;
  overflow: hidden;
  border-radius: ${({ $radius, theme }) => theme.radius[$radius]};
  background: ${({ $raised, theme }) =>
    $raised ? theme.color.surface.raised : theme.color.surface.card};
  border: 1px solid ${({ $live, theme }) => ($live ? theme.color.line.live : theme.color.line.card)};
  box-shadow: ${({ $raised, theme }) => ($raised ? theme.shadow.pop : theme.shadow.card)};
  padding: ${({ $padding }) => $padding};
  color: ${({ theme }) => theme.color.text.heading};
  font-family: ${({ theme }) => theme.font.sans};
`;

const Rail = styled.span`
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: ${({ theme }) => theme.color.foxlight};
`;

/**
 * Surface card: starlight hairline, ridge fill, card shadow. `live` marks a
 * job in progress with the amber rail; `raised` is the popover surface.
 */
export const Card = ({
  live = false,
  raised = false,
  radius = 'card',
  padding = '22px',
  as = 'div',
  children,
  'data-testid': testId,
}: CardProps) => (
  <Root as={as} $live={live} $raised={raised} $radius={radius} $padding={padding} data-testid={testId}>
    {live && <Rail aria-hidden data-live-rail />}
    {children}
  </Root>
);
