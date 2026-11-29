import styled from 'styled-components';
import type { EditorRowProps } from './EditorRow.types';

const Row = styled.div`
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  align-items: start;
  gap: ${({ theme }) => theme.space[4]};
  padding: 10px 0;
  border-bottom: 1px solid ${({ theme }) => theme.color.line.hair};
  &:last-child {
    border-bottom: 0;
  }
`;

const Label = styled.div`
  padding-top: 7px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Cell = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[2]};
  min-width: 0;
`;

/** One row of an editor popover: a mono label beside its control and hint. */
export const EditorRow = ({ label, children }: EditorRowProps) => (
  <Row>
    <Label>{label}</Label>
    <Cell>{children}</Cell>
  </Row>
);
