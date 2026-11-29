import styled from 'styled-components';
import type { PageHeaderProps } from './PageHeader.types';

const Root = styled.header`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[7]};
`;

const Left = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space[6]};
`;

const Title = styled.h1`
  margin: 0;
  font-size: ${({ theme }) => theme.font.size.display};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  letter-spacing: -0.025em;
  color: ${({ theme }) => theme.color.text.heading};
`;

const Meta = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.label};
`;

const Subtitle = styled.p`
  flex-basis: 100%;
  margin: 4px 0 0;
  font-size: ${({ theme }) => theme.font.size.body};
  color: ${({ theme }) => theme.color.text.muted};
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  flex-shrink: 0;
`;

/** The head of a list screen: display title, facts, one line, controls on the right. */
export const PageHeader = ({ title, subtitle, meta, actions, 'data-testid': testId }: PageHeaderProps) => (
  <Root data-testid={testId}>
    <Left>
      <Title>{title}</Title>
      {meta !== undefined && <Meta>{meta}</Meta>}
      {subtitle !== undefined && <Subtitle>{subtitle}</Subtitle>}
    </Left>
    {actions !== undefined && <Actions>{actions}</Actions>}
  </Root>
);
