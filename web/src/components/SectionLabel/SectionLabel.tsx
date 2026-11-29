import styled from 'styled-components';
import type { SectionLabelProps } from './SectionLabel.types';

const Root = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin: 0;
`;

const Text = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  font-weight: ${({ theme }) => theme.font.weight.regular};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.label};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Right = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.starlight};
`;

/** Mono uppercase label heading a region, with an optional right-aligned link. */
export const SectionLabel = ({ children, right, as = 'div', 'data-testid': testId }: SectionLabelProps) => (
  <Root as={as} data-testid={testId}>
    <Text>{children}</Text>
    {right !== undefined && <Right>{right}</Right>}
  </Root>
);
