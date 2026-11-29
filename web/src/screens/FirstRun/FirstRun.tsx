import { useRef, useState } from 'react';
import styled from 'styled-components';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { FleetCard } from '../../components/FleetCard';
import { PromptSurface } from '../../components/PromptSurface';
import { AddReference } from '../../components/ReferenceChip';
import { SectionLabel } from '../../components/SectionLabel';
import { Slate, SlateField } from '../../components/Slate';
import { Stack } from '../../components/Stack';
import { TryCard } from '../../components/TryCard';
import { MODEL_DISPLAY_NAME } from '../../app/fleet';
import type { FirstRunProps } from './FirstRun.types';
import { TRY_SHOTS } from './shots';

const Body = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) ${({ theme }) => theme.layout.rail};
  gap: ${({ theme }) => theme.space[12]};
  padding: ${({ theme }) => theme.space[12]};
`;

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space[3]};
  padding: 10px 28px 0;
`;

const SlateFrame = styled.div`
  margin: 22px 28px 0;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
  padding-top: 16px;
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[6]};
  padding: 20px 28px 24px;
`;

const Left = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space[3]};
`;

const Right = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[6]};
`;

const Hint = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.label};
`;

const Tries = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: ${({ theme }) => theme.space[5]};
`;

const Muted = styled.span`
  color: ${({ theme }) => theme.color.text.muted};
`;

/** An empty compose: the writing surface with nothing in it, three shots to try, the fleet already ready. */
export const FirstRun = ({ shots = TRY_SHOTS, onPick, onWrite, fleetTitle, fleetSummary, fleetState = 'ready', onFleetDetails, onAttach, renderHost, modelName = MODEL_DISPLAY_NAME, engine, 'data-testid': testId }: FirstRunProps) => {
  // Sound is a style reference on H3 and source audio on an LTX card that takes it.
  const ltx = engine?.family === 'ltx-2.5';
  const audioChip = ltx ? (engine.audio_conditioning === true ? '+ source audio' : null) : '+ audio reference';
  // An input method composes in the writing area before it commits, and the
  // browser binds the rest of the composition to that node; the hand-over
  // to the compose screen, which replaces the node, waits for the end.
  const composing = useRef(false);
  const [composed, setComposed] = useState('');
  return (
  <Body data-testid={testId}>
    <Stack gap={8}>
      <PromptSurface
        value={composed}
        onChange={(text) => {
          if (composing.current) {
            setComposed(text);
          } else {
            onWrite(text);
          }
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={(text) => {
          composing.current = false;
          setComposed('');
          if (text !== '') {
            onWrite(text);
          }
        }}
        label="Shot 01 · untitled"
        meta="new"
        placeholder="Describe the shot. Plain intent works: subject, place, light, one camera move, what we hear. Or paste a prompt in the model's own structure."
        aria-label="Prompt"
      >
        <Chips>
          <AddReference label="+ start frame" onClick={() => { onAttach?.('first_frame'); }} />
          {audioChip !== null && <AddReference label={audioChip} onClick={() => { onAttach?.('reference'); }} />}
        </Chips>
        <SlateFrame>
          <Slate>
            <SlateField label="mode" value={<Muted>text → video + audio</Muted>} />
            <SlateField label="length" value={<Muted>{engine === undefined ? '4 s' : `${String(engine.default_seconds)} s`}</Muted>} />
            <SlateField label="frame" value={<Muted>{engine === undefined ? '16:9 · 1344×768' : `1:1 · ${String(engine.trained_short_edge)}×${String(engine.trained_short_edge)}`}</Muted>} />
            <SlateField label="steps" value={<Muted>{engine?.family === 'ltx-2.5' ? `${String(engine.default_steps)} base` : '4 · fastest'}</Muted>} />
            <SlateField label="seed" value={<Muted>auto</Muted>} />
            <SlateField label="audio" value={<Muted>generated</Muted>} />
          </Slate>
        </SlateFrame>
        <Actions>
          <Left>
            {engine?.family !== 'ltx-2.5' && <Button variant="secondary" disabled>
              Refine with guides
            </Button>}
            <Button variant="secondary" disabled>
              Plan
            </Button>
          </Left>
          <Right>
            <Hint>write something to render</Hint>
            <Button variant="primary" disabled>
              Render
            </Button>
          </Right>
        </Actions>
      </PromptSurface>
      <Tries>
        {shots.map((shot) => (
          <TryCard
            key={shot.title}
            title={shot.title}
            body={shot.body}
            onPick={() => {
              onPick(shot.title);
            }}
          />
        ))}
      </Tries>
    </Stack>
    <Stack gap={6}>
      <SectionLabel>Renders</SectionLabel>
      <EmptyState
        dashed
        title="Nothing rendered yet"
        body={renderHost !== undefined ? `Your first take lands here. Renders run on ${renderHost} with ${modelName}.` : `Your first take lands here. Renders run on your fleet with ${modelName}.`}
      />
      <FleetCard state={fleetState} title={fleetTitle} summary={fleetSummary} onDetails={onFleetDetails} />
    </Stack>
  </Body>
  );
};
