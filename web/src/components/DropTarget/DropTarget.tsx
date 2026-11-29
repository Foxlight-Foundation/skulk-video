import { useState, type DragEvent } from 'react';
import styled from 'styled-components';
import type { DropTargetProps } from './DropTarget.types';

const Root = styled.div<{ $over: boolean; $clickable: boolean }>`
  border-radius: ${({ theme }) => theme.radius.xl};
  border: 1px dashed ${({ $over, theme }) => ($over ? theme.color.foxlight : theme.color.line.strong)};
  background: ${({ $over, theme }) => ($over ? theme.color.fill.live : 'transparent')};
  padding: 18px 12px;
  text-align: center;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: ${({ theme }) => theme.font.size.bodySm};
  line-height: 1.5;
  color: ${({ theme }) => theme.color.text.muted};
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Hint = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  color: ${({ theme }) => theme.color.text.label};
`;

/** A dashed place to drop media; lights amber while a drag hovers it. */
export const DropTarget = ({ title, hint, onDrop, onPick, 'data-testid': testId }: DropTargetProps) => {
  const [over, setOver] = useState(false);
  const clickable = onPick !== undefined;
  return (
    <Root
      $over={over}
      $clickable={clickable}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={clickable ? title : undefined}
      data-testid={testId}
      data-over={over}
      onClick={onPick}
      onKeyDown={
        clickable
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onPick();
              }
            }
          : undefined
      }
      onDragOver={(event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={(event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setOver(false);
        onDrop(Array.from(event.dataTransfer.files));
      }}
    >
      <div>{title}</div>
      {hint !== undefined && <Hint>{hint}</Hint>}
    </Root>
  );
};
