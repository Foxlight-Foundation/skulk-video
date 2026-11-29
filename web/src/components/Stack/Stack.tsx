import styled, { css } from 'styled-components';
import type { StackProps } from './Stack.types';

const alignment = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
} as const;

const distribution = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  between: 'space-between',
} as const;

const Root = styled.div<{
  $direction: NonNullable<StackProps['direction']>;
  $gap: NonNullable<StackProps['gap']>;
  $align: NonNullable<StackProps['align']>;
  $justify: NonNullable<StackProps['justify']>;
  $wrap: boolean;
}>`
  display: flex;
  flex-direction: ${({ $direction }) => $direction};
  gap: ${({ theme, $gap }) => theme.space[$gap]};
  align-items: ${({ $align }) => alignment[$align]};
  justify-content: ${({ $justify }) => distribution[$justify]};
  ${({ $wrap }) =>
    $wrap &&
    css`
      flex-wrap: wrap;
    `}
`;

/**
 * A flex layout primitive: direction, gap from the spacing scale, alignment.
 * Every screen composes with it rather than writing flex rules by hand.
 */
export const Stack = ({
  direction = 'column',
  gap = 3,
  align = 'stretch',
  justify = 'start',
  wrap = false,
  as = 'div',
  children,
  'data-testid': testId,
}: StackProps) => (
  <Root
    as={as}
    $direction={direction}
    $gap={gap}
    $align={align}
    $justify={justify}
    $wrap={wrap}
    data-testid={testId}
  >
    {children}
  </Root>
);
