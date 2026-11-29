import styled from 'styled-components';
import { EditorRow } from '../EditorRow';
import { decimalIn, NumberField } from '../NumberField';
import type { ControlSettingsProps } from './ControlSettings.types';

const Line = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  min-width: 0;
`;

const Hint = styled.span`
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: 1.45;
  color: ${({ theme }) => theme.color.text.label};
`;

const Problem = styled.span`
  font-size: ${({ theme }) => theme.font.size.caption};
  color: ${({ theme }) => theme.color.danger};
`;

const Word = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  color: ${({ theme }) => theme.color.text.label};
`;

/**
 * The ControlNet's strength and its start-to-end window. One set steers
 * both a followed clip and a painted region, so both editors show these
 * same rows. Each value starts blank at the card's default and says so; a
 * cleared field goes back to it.
 */
export const ControlSettings = ({
  noun,
  strength,
  defaultStrength,
  strengthBounds,
  onStrength,
  strengthHint,
  start,
  end,
  defaultWindow,
  onWindow,
  windowHint,
}: ControlSettingsProps) => {
  const from = start ?? defaultWindow[0];
  const until = end ?? defaultWindow[1];
  return (
    <>
      <EditorRow label="Strength">
        <Line>
          <NumberField
            value={strength}
            parse={decimalIn(strengthBounds[0], strengthBounds[1])}
            onCommit={onStrength}
            placeholder={String(defaultStrength ?? 1)}
            label={`${noun} strength`}
          />
          <Word>{strength === null ? 'card default' : `card ${String(defaultStrength ?? 1)}`}</Word>
        </Line>
        <Hint>{strengthHint}</Hint>
      </EditorRow>
      <EditorRow label="Window">
        <Line>
          <NumberField
            value={start}
            parse={decimalIn(0, 1)}
            onCommit={(value) => {
              onWindow(value, end);
            }}
            placeholder={String(defaultWindow[0])}
            label={`${noun} from`}
          />
          <Word>→</Word>
          <NumberField
            value={end}
            parse={decimalIn(0, 1)}
            onCommit={(value) => {
              onWindow(start, value);
            }}
            placeholder={String(defaultWindow[1])}
            label={`${noun} until`}
          />
        </Line>
        {from >= until ? <Problem role="alert">It must start before it stops.</Problem> : <Hint>{windowHint}</Hint>}
      </EditorRow>
    </>
  );
};
