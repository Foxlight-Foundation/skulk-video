import styled, { css } from 'styled-components';
import { backgroundImage } from '../backgroundImage';
import type { AddReferenceProps, ReferenceChipProps, ReferenceKind } from './ReferenceChip.types';

const Root = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: 6px 10px 6px 6px;
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surface.raised};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  font-family: ${({ theme }) => theme.font.sans};
`;

const Thumb = styled.span.attrs<{ $kind: ReferenceKind; $url: string | undefined }>(({ $url }) => backgroundImage($url))`
  width: 28px;
  height: 20px;
  border-radius: ${({ theme }) => theme.radius.xs};
  background-size: cover;
  background-position: center;
  ${({ $kind, theme }) =>
    $kind === 'audio'
        ? css`
            background-image: repeating-linear-gradient(90deg, ${theme.color.ridge4} 0 2px, ${theme.color.ridge3} 2px 6px);
          `
        : css`
            background-image: linear-gradient(135deg, #f6d8a4, #c9762a 60%, #3b3f6b);
          `}
`;

const Name = styled.span`
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.text.body};
`;

const Role = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
  text-transform: uppercase;
`;

const Remove = styled.button`
  border: 0;
  background: transparent;
  color: ${({ theme }) => theme.color.text.label};
  cursor: pointer;
  padding: 0;
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: 1;
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

const Add = styled.button`
  padding: 6px 12px;
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 1px dashed ${({ theme }) => theme.color.line.strong};
  background: transparent;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  color: ${({ theme }) => theme.color.text.muted};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
    background: ${({ theme }) => theme.color.fill.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

/** A referenced asset attached to a shot, with its role and an optional remove. */
export const ReferenceChip = ({ name, role, kind = 'image', thumbnail, onRemove, 'data-testid': testId }: ReferenceChipProps) => (
  <Root data-testid={testId}>
    <Thumb aria-hidden $kind={kind} $url={thumbnail} />
    <Name>{name}</Name>
    {role !== undefined && <Role>{role}</Role>}
    {onRemove !== undefined && (
      <Remove type="button" onClick={onRemove} aria-label={`Remove ${name}`}>
        ×
      </Remove>
    )}
  </Root>
);

/** The dashed add affordance beside the chips. */
export const AddReference = ({ onClick, label = '+ reference', 'data-testid': testId }: AddReferenceProps) => (
  <Add type="button" onClick={onClick} data-testid={testId}>
    {label}
  </Add>
);
