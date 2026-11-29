import styled, { css } from 'styled-components';
import { liveDot } from '../../theme/motion';
import { backgroundImage } from '../backgroundImage';
import { DeleteTake } from '../DeleteTake';
import type { TakeRowProps, TakeStatus } from './TakeRow.types';

/* The row is one button, and a button cannot hold another, so the delete
   sits beside it in a quiet flex line. */
const Root = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
  width: 100%;
`;

const Row = styled.button<{ $status: TakeStatus; $selected: boolean; $clickable: boolean }>`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[5]};
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border-radius: ${({ theme }) => theme.radius.xl};
  border: 1px solid
    ${({ $status, $selected, theme }) =>
      $status === 'running' ? theme.color.line.live : $status === 'failed' ? theme.color.line.danger : $selected ? theme.color.line.strong : theme.color.line.card};
  background: ${({ $selected, theme }) => ($selected ? theme.color.surface.raised : theme.color.surface.card)};
  font-family: ${({ theme }) => theme.font.sans};
  text-align: left;
  color: ${({ theme }) => theme.color.text.heading};
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};
  ${({ $clickable, theme }) =>
    $clickable &&
    css`
      &:hover {
        border-color: ${theme.color.line.strong};
      }
    `}
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Thumb = styled.span.attrs<{ $url: string | undefined }>(({ $url }) => backgroundImage($url))`
  position: relative;
  width: 64px;
  height: 36px;
  flex-shrink: 0;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.surface.raised};
  background-size: cover;
  background-position: center;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const Dot = styled.span`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ theme }) => theme.color.foxlight};
  animation: ${liveDot} 1.6s ${({ theme }) => theme.motion.ease} infinite;
`;

const Text = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
`;

const Label = styled.span`
  font-size: ${({ theme }) => theme.font.size.body};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
`;

const Meta = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
`;

const Right = styled.span<{ $danger?: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ $danger, theme }) => ($danger ? theme.color.danger : theme.color.foxlight)};
  flex-shrink: 0;
`;

/** One take in a shot's list: thumb, name, facts, and its state or star. */
export const TakeRow = ({ label, meta, thumbnail, status = 'succeeded', starred = false, kept = false, selected = false, onClick, onDelete, 'data-testid': testId }: TakeRowProps) => (
  <Root>
    <Row
      type="button"
      $status={status}
      $selected={selected}
      $clickable={onClick !== undefined}
      disabled={onClick === undefined}
      aria-pressed={selected}
      onClick={onClick}
      data-testid={testId}
      data-status={status}
    >
      <Thumb aria-hidden $url={status === 'succeeded' ? thumbnail : undefined}>{status === 'running' && <Dot />}</Thumb>
      <Text>
        <Label>{label}</Label>
        {meta !== undefined && <Meta>{meta}</Meta>}
      </Text>
      {status === 'succeeded' ? (starred ? <Right>★ best</Right> : kept && <Right>kept</Right>) : <Right $danger={status === 'failed'}>{status === 'uncertain' ? 'may not have started' : status === 'removed' ? 'clip removed' : status}</Right>}
    </Row>
    {status !== 'running' && status !== 'queued' && onDelete !== undefined && <DeleteTake compact title={label} onDelete={onDelete} />}
  </Root>
);
