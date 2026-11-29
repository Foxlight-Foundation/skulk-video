import styled from 'styled-components';
import type { TryCardProps } from './TryCard.types';

const Root = styled.button`
  display: block;
  width: 100%;
  padding: 14px 16px;
  border-radius: ${({ theme }) => theme.radius.xl};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  background: rgba(13, 18, 38, 0.6);
  font-family: ${({ theme }) => theme.font.sans};
  text-align: left;
  color: ${({ theme }) => theme.color.text.heading};
  cursor: pointer;
  &:hover {
    border-color: ${({ theme }) => theme.color.line.strong};
    background: ${({ theme }) => theme.color.surface.card};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Eyebrow = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Title = styled.div`
  margin-top: 6px;
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
`;

const Body = styled.div`
  margin-top: 3px;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: ${({ theme }) => theme.font.lineHeight.body};
  color: ${({ theme }) => theme.color.text.muted};
`;

/** A first-run suggestion: one shot to try, picked with a click. */
export const TryCard = ({ eyebrow = 'TRY', title, body, onPick, 'data-testid': testId }: TryCardProps) => (
  <Root type="button" onClick={onPick} data-testid={testId}>
    <Eyebrow>{eyebrow}</Eyebrow>
    <Title>{title}</Title>
    <Body>{body}</Body>
  </Root>
);
