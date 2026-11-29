import styled from 'styled-components';
import type { ModelChipProps } from './ModelChip.types';

const Root = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: 6px 12px 6px 8px;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: rgba(13, 18, 38, 0.7);
  cursor: pointer;
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
  &:hover {
    border-color: ${({ theme }) => theme.color.line.strong};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Badge = styled.span`
  width: 22px;
  height: 22px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.surface.selected};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  color: ${({ theme }) => theme.color.starlight};
`;

const Name = styled.span`
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
`;

const Meta = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
`;


/**
 * The current model and where it stands; opens the model settings. The shot's
 * own model menu is where a model is chosen, so the chip carries no caret and
 * promises no menu of its own.
 */
export const ModelChip = ({ name, abbr, meta, onClick, 'data-testid': testId }: ModelChipProps) => (
  <Root type="button" onClick={onClick} title="Model settings" data-testid={testId}>
    {abbr !== undefined && <Badge aria-hidden>{abbr}</Badge>}
    <Name>{name}</Name>
    {meta !== undefined && <Meta>{meta}</Meta>}
  </Root>
);
