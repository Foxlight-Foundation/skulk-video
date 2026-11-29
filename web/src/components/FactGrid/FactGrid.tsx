import styled from 'styled-components';
import type { FactGridProps } from './FactGrid.types';

const Root = styled.dl<{ $columns: 1 | 2; $sm: boolean }>`
  display: grid;
  grid-template-columns: repeat(${({ $columns }) => $columns}, 1fr);
  gap: ${({ $sm }) => ($sm ? '8px 14px' : '12px 16px')};
  margin: 0;
`;

const Item = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
`;

const Label = styled.dt`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Value = styled.dd<{ $sm: boolean }>`
  margin: 0;
  font-size: ${({ $sm, theme }) => ($sm ? theme.font.size.bodySm : theme.font.size.body)};
  font-weight: ${({ $sm, theme }) => ($sm ? theme.font.weight.regular : theme.font.weight.semibold)};
  color: ${({ theme }) => theme.color.text.heading};
  overflow-wrap: anywhere;
`;

const Meta = styled.span`
  margin-left: 6px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  font-weight: ${({ theme }) => theme.font.weight.regular};
  color: ${({ theme }) => theme.color.text.label};
`;

/** The two-column grid of mono-labelled facts: a plan, a model node, an asset. */
export const FactGrid = ({ items, columns = 2, size = 'md', 'data-testid': testId }: FactGridProps) => (
  <Root $columns={columns} $sm={size === 'sm'} data-testid={testId}>
    {items.map((item) => (
      <Item key={item.label}>
        <Label>{item.label}</Label>
        <Value $sm={size === 'sm'}>
          {item.value}
          {item.meta !== undefined && <Meta>{item.meta}</Meta>}
        </Value>
      </Item>
    ))}
  </Root>
);
