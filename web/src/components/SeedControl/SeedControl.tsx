import { NumberField } from '../NumberField';
import styled from 'styled-components';
import type { SeedControlProps } from './SeedControl.types';

const Root = styled.div`
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  padding: 12px 14px;
  font-family: ${({ theme }) => theme.font.mono};
`;

const Label = styled.div`
  font-size: ${({ theme }) => theme.font.monoSize.micro};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  margin-top: ${({ theme }) => theme.space[2]};
`;

const Value = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.number};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Pill = styled.button<{ $live?: boolean; $on?: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  border-radius: ${({ theme }) => theme.radius.pill};
  padding: 3px 8px;
  cursor: pointer;
  border: 1px solid ${({ $live, theme }) => ($live ? theme.color.line.live : theme.color.line.control)};
  color: ${({ $live, $on, theme }) => ($live ? theme.color.foxlight : $on ? theme.color.text.heading : theme.color.text.label)};
  background: ${({ $on, theme }) => ($on ? theme.color.surface.selected : 'transparent')};
  &:first-of-type {
    margin-left: auto;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Note = styled.div`
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text.label};
  margin-top: ${({ theme }) => theme.space[4]};
`;

const SEED_MAX = 2 ** 32 - 1;

/** A typed seed: a whole number the engine takes, or blank for auto. */
const parseSeed = (text: string): number | null | undefined => {
  if (text.trim() === '') return null;
  const seed = Number(text);
  return Number.isInteger(seed) && seed >= 0 && seed <= SEED_MAX ? seed : undefined;
};

/**
 * Seed read-out with New (amber) and Lock; locked seeds carry across takes.
 * Given `onSet`, the seed can be typed, and Auto lets the plan choose again.
 */
export const SeedControl = ({ value, locked = false, onNew, onLock, onSet, 'data-testid': testId }: SeedControlProps) => (
  <Root data-testid={testId}>
    <Label>Seed</Label>
    <Row>
      {onSet === undefined ? <Value>{value}</Value> : <NumberField wide label="Seed value" value={value === 'auto' ? null : value} placeholder="auto" parse={parseSeed} onCommit={onSet} range={`a whole number from 0 to ${String(SEED_MAX)}, or blank for auto`} />}
      {onSet !== undefined && value !== 'auto' && (
        <Pill type="button" onClick={() => { onSet(null); }} aria-label="Automatic seed">
          auto
        </Pill>
      )}
      <Pill type="button" $live onClick={onNew} aria-label="New seed">
        ⟳ new
      </Pill>
      <Pill type="button" $on={locked} aria-pressed={locked} onClick={onLock}>
        {locked ? 'locked' : 'lock'}
      </Pill>
    </Row>
    <Note>{locked ? 'this seed carries across takes' : 'locked seeds carry across takes'}</Note>
  </Root>
);
