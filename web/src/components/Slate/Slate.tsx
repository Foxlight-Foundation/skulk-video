import styled from 'styled-components';
import type { SlateFieldProps, SlateProps } from './Slate.types';

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px 26px;
  align-items: baseline;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
  padding-top: ${({ theme }) => theme.space[7]};
`;

const Field = styled.button`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[1]};
  background: transparent;
  border: 0;
  padding: 0;
  cursor: pointer;
  text-align: left;
  font-family: ${({ theme }) => theme.font.mono};
  color: ${({ theme }) => theme.color.text.heading};
  &:disabled {
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

const Label = styled.span`
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Value = styled.span`
  font-size: ${({ theme }) => theme.font.monoSize.slate};
  border-bottom: 1px dotted ${({ theme }) => theme.color.line.strong};
  padding-bottom: 1px;
`;

const Accent = styled.span`
  color: ${({ theme }) => theme.color.foxlight};
  margin-left: ${({ theme }) => theme.space[1]};
`;

/** A read-out setting on the slate line under the prompt; click opens its editor. */
export const SlateField = ({ label, value, accent, onClick, 'data-testid': testId }: SlateFieldProps) => (
  <Field type="button" onClick={onClick} disabled={onClick === undefined} data-testid={testId}>
    <Label>{label}</Label>
    <Value>
      {value}
      {accent !== undefined && <Accent>{accent}</Accent>}
    </Value>
  </Field>
);

/** The slate line: the shot's settings as mono read-outs. */
export const Slate = ({ children, 'data-testid': testId }: SlateProps) => <Row data-testid={testId}>{children}</Row>;
