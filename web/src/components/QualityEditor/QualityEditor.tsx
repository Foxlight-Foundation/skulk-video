import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import styled from 'styled-components';
import { NumberField } from '../NumberField';
import { Option, Select } from '../Select';
import { SegmentedControl } from '../SegmentedControl';
import type { EngineFieldName, EngineSettingsProps, EngineTierProps, QualityEditorProps } from './QualityEditor.types';

const Root = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[4]};
  min-width: 0;
`;

const Summary = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[2]} ${({ theme }) => theme.space[4]};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.muted};
`;

const Disclosure = styled.button`
  display: inline-flex;
  white-space: nowrap;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
  border: 0;
  padding: 2px 0;
  background: transparent;
  cursor: pointer;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.tag};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
  &:hover {
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

const Chevron = styled.span<{ $open: boolean }>`
  display: inline-block;
  transform: rotate(${({ $open }) => ($open ? '90deg' : '0deg')});
  transition: transform ${({ theme }) => theme.motion.fast};
`;

const Tier = styled.div`
  display: flex;
  flex-direction: column;
  border-top: 1px solid ${({ theme }) => theme.color.line.hair};
`;

const Row = styled.div`
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  align-items: start;
  gap: ${({ theme }) => theme.space[4]};
  padding: 10px 0;
  border-bottom: 1px solid ${({ theme }) => theme.color.line.hair};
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

const Line = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  min-width: 0;
`;


const Field = styled.input`
  width: 72px;
  padding: 6px 8px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  background: ${({ theme }) => theme.color.surface.raised};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.slate};
  color: ${({ theme }) => theme.color.text.heading};
  &::placeholder {
    color: ${({ theme }) => theme.color.text.label};
  }
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.color.line.strong};
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Times = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  color: ${({ theme }) => theme.color.text.label};
`;

const Note = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
`;

const Was = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[1]};
  padding: 2px 4px 2px 8px;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.fill.live};
  border: 1px solid ${({ theme }) => theme.color.line.live};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.foxlight};
  white-space: nowrap;
`;

const Undo = styled.button`
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border: 0;
  padding: 0;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  cursor: pointer;
  font-size: 12px;
  line-height: 1;
  color: ${({ theme }) => theme.color.foxlight};
  &:hover {
    background: ${({ theme }) => theme.color.fill.liveStrong};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const Hint = styled.span<{ $caution?: boolean }>`
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: 1.45;
  color: ${({ $caution = false, theme }) => ($caution ? theme.color.foxlight : theme.color.text.label)};
`;

const Problem = styled.span`
  font-size: ${({ theme }) => theme.font.size.caption};
  color: ${({ theme }) => theme.color.danger};
`;

const Foot = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[4]};
  padding-top: 10px;
`;

const Cost = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.heading};
  & > span {
    color: ${({ theme }) => theme.color.text.label};
  }
`;

const Reset = styled.button`
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.md};
  padding: 5px 10px;
  background: transparent;
  cursor: pointer;
  font-family: ${({ theme }) => theme.font.sans};
  font-size: 12px;
  color: ${({ theme }) => theme.color.text.body};
  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.color.fill.hover};
    color: ${({ theme }) => theme.color.text.heading};
  }
  &:disabled {
    cursor: default;
    opacity: 0.45;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
`;

const TITLES: Record<EngineFieldName, string> = {
  steps: 'steps',
  adapter: 'adapter',
  strength: 'strength',
  canvas: 'canvas',
  sampler: 'sampler',
  scheduler: 'schedule',
  videoShift: 'video shift',
  audioShift: 'audio shift',
  referenceSizing: 'references',
};

/** The preset's value beside a departed field, with a one-click way back to it. */
const Departure = ({ field, was, onReset }: { field: EngineFieldName; was: string | undefined; onReset: (field: EngineFieldName) => void }) =>
  was === undefined ? null : (
    <Was>
      was {was}
      <Undo
        type="button"
        aria-label={`Reset ${TITLES[field]} to the preset`}
        title={`Back to ${was}`}
        onClick={() => {
          onReset(field);
        }}
      >
        ↺
      </Undo>
    </Was>
  );

const wholeIn =
  (low: number, high: number) =>
  (text: string): number | undefined => {
    const value = Number(text.trim());
    return text.trim() !== '' && Number.isInteger(value) && value >= low && value <= high ? value : undefined;
  };

/** A shift inside the engine's range; a cleared field goes back to the adapter's or the card's. */
const shiftIn =
  (low: number, high: number) =>
  (text: string): number | null | undefined => {
    if (text.trim() === '') {
      return null;
    }
    const value = Number(text.trim());
    return Number.isFinite(value) && value >= low && value <= high ? Math.round(value * 100) / 100 : undefined;
  };

/** Strength 0 to 2; a cleared field goes back to the card's own. */
const strengthOf = (text: string): number | null | undefined => {
  if (text.trim() === '') {
    return null;
  }
  const value = Number(text.trim());
  return Number.isFinite(value) && value >= 0 && value <= 2 ? Math.round(value * 100) / 100 : undefined;
};

/** Exact width and height, committed together when both are typed. */
const CustomCanvas = ({ size, onCommit }: { size: { width: number; height: number }; onCommit: (width: number, height: number) => string | null }) => {
  const [width, setWidth] = useState(String(size.width));
  const [height, setHeight] = useState(String(size.height));
  const [problem, setProblem] = useState<string | null>(null);
  // The committed size comes back snapped to the card's multiple.
  const [shown, setShown] = useState(size);
  if (shown.width !== size.width || shown.height !== size.height) {
    setShown(size);
    setWidth(String(size.width));
    setHeight(String(size.height));
  }
  const commit = (): void => {
    const next = onCommit(Number(width), Number(height));
    setProblem(next);
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      commit();
    }
  };
  return (
    <Cell>
      <Line>
        <Field aria-label="Canvas width" inputMode="numeric" value={width} onChange={(event) => { setWidth(event.target.value); }} onBlur={commit} onKeyDown={keys} />
        <Times>×</Times>
        <Field aria-label="Canvas height" inputMode="numeric" value={height} onChange={(event) => { setHeight(event.target.value); }} onBlur={commit} onKeyDown={keys} />
      </Line>
      {problem !== null && <Problem role="alert">{problem}</Problem>}
    </Cell>
  );
};

/** The rows of the engine's further settings: its own lists and defaults, nothing the studio chose. */
const settingRows = (
  settings: EngineSettingsProps,
  was: EngineTierProps['was'],
  onResetField: EngineTierProps['onResetField'],
  picking: 'sampler' | 'scheduler' | null,
  setPicking: (picking: 'sampler' | 'scheduler' | null) => void,
): [EngineFieldName, ReactNode, (string | undefined)?][] => {
  const [low, high] = settings.shiftBounds;
  const list = (field: 'sampler' | 'scheduler', value: string, choices: readonly string[], onChoose: (choice: string) => void, label: string) => (
    <Line key={field}>
      <Select
        value={value}
        inline
        open={picking === field}
        onToggle={() => {
          setPicking(picking === field ? null : field);
        }}
        aria-label={label}
      >
        {choices.map((choice) => (
          <Option
            key={choice}
            selected={choice === value}
            onSelect={() => {
              setPicking(null);
              onChoose(choice);
            }}
          >
            {choice}
          </Option>
        ))}
      </Select>
      <Departure field={field} was={was[field]} onReset={onResetField} />
    </Line>
  );
  const shift = (field: 'videoShift' | 'audioShift', value: number | null, fallback: string, onCommit: (shift: number | null) => void, label: string) => (
    <Line key={field}>
      <NumberField value={value} parse={shiftIn(low, high)} onCommit={onCommit} placeholder={fallback.split(' ')[0]} label={label} />
      <Note>{value === null ? fallback : `${String(low)} to ${String(high)}`}</Note>
      <Departure field={field} was={was[field]} onReset={onResetField} />
    </Line>
  );
  const rows: [EngineFieldName, ReactNode, (string | undefined)?][] = [
    ['sampler', list('sampler', settings.sampler, settings.samplers, settings.onSampler, 'Sampler'), 'How each step moves toward the picture; some samplers make two model passes a step.'],
    ['scheduler', list('scheduler', settings.scheduler, settings.schedulers, settings.onScheduler, 'Schedule'), 'How the steps are spread from noise to picture.'],
    [
      'videoShift',
      shift('videoShift', settings.videoShift, settings.videoShiftDefault, settings.onVideoShift, 'Video shift'),
      'Higher spends more of the steps on composition and motion, lower on fine detail. Blank keeps the value shown.',
    ],
    ['audioShift', shift('audioShift', settings.audioShift, settings.audioShiftDefault, settings.onAudioShift, 'Audio shift'), 'The same for the soundtrack.'],
  ];
  if (settings.referenceSizing !== undefined && settings.onReferenceSizing !== undefined) {
    rows.push([
      'referenceSizing',
      <Line key="referenceSizing">
        <SegmentedControl
          size="sm"
          options={[
            { label: 'Match', value: 'match' },
            { label: 'Max', value: 'max' },
          ]}
          value={settings.referenceSizing}
          onChange={settings.onReferenceSizing}
          aria-label="Reference sizing"
        />
        <Departure field="referenceSizing" was={was.referenceSizing} onReset={onResetField} />
      </Line>,
      'Match scales each reference to the canvas; max keeps it at full resolution, for a closer likeness at more cost.',
    ]);
  }
  return rows;
};

const EngineTier = ({ engine, onReset }: { engine: EngineTierProps; onReset: () => void }) => {
  const [picking, setPicking] = useState(false);
  const [listing, setListing] = useState<'sampler' | 'scheduler' | null>(null);
  const changes = Object.keys(engine.was).length;
  const megapixels = ((engine.canvasSize.width * engine.canvasSize.height) / 1_000_000).toFixed(2);
  const offDistillation = engine.adapter !== null && engine.distilledSteps !== null && engine.steps !== engine.distilledSteps;
  const rows: [EngineFieldName, ReactNode, (string | undefined)?][] = [
    [
      'steps',
      <Cell key="steps">
        <Line>
          <NumberField value={engine.steps} parse={wholeIn(1, 100)} onCommit={(value) => { if (value !== null) { engine.onSteps(value); } }} label="Steps" />
          <Departure field="steps" was={engine.was.steps} onReset={engine.onResetField} />
        </Line>
        {offDistillation ? (
          <Hint $caution>
            The adapter was distilled for {engine.distilledSteps} steps; other counts land its hops in the wrong places.
          </Hint>
        ) : (
          <Hint>{engine.adapter === null ? 'The full schedule: more steps refine detail and cost time.' : 'The count the adapter was distilled for.'}</Hint>
        )}
      </Cell>,
    ],
    [
      'adapter',
      <Line key="adapter">
        <Select
          value={engine.adapter ?? 'none'}
          meta={engine.adapter === null ? engine.fullSchedule : engine.adapters.find((adapter) => adapter.name === engine.adapter)?.meta}
          open={picking}
          onToggle={() => {
            setPicking((open) => !open);
          }}
          aria-label="Adapter"
        >
          {engine.adapters.map((adapter) => (
            <Option
              key={adapter.name}
              selected={adapter.name === engine.adapter}
              meta={adapter.meta}
              onSelect={() => {
                setPicking(false);
                engine.onAdapter(adapter.name);
              }}
            >
              {adapter.name}
            </Option>
          ))}
          <Option
            selected={engine.adapter === null}
            meta={engine.fullSchedule}
            onSelect={() => {
              setPicking(false);
              engine.onAdapter(null);
            }}
          >
            none
          </Option>
        </Select>
        <Departure field="adapter" was={engine.was.adapter} onReset={engine.onResetField} />
      </Line>,
      'A turbo adapter reaches a clip in a few steps; none runs the full schedule.',
    ],
    [
      'strength',
      <Line key="strength">
        {engine.adapter === null ? (
          <Note>no adapter</Note>
        ) : (
          <>
            <NumberField
              value={engine.strength}
              parse={strengthOf}
              onCommit={engine.onStrength}
              placeholder={engine.cardStrength === null ? 'card' : String(engine.cardStrength)}
              label="Adapter strength"
            />
            <Note>{engine.strength === null ? 'card default' : '0 to 2'}</Note>
          </>
        )}
        <Departure field="strength" was={engine.was.strength} onReset={engine.onResetField} />
      </Line>,
      engine.adapter === null ? undefined : 'How hard the adapter pulls; lower keeps more of the base model.',
    ],
    [
      'canvas',
      <Cell key="canvas">
        <Line>
          <SegmentedControl
            size="sm"
            options={[
              { label: 'Trained', value: 'trained' },
              ...(engine.draftAvailable ? [{ label: 'Draft', value: 'draft' } as const] : []),
              { label: 'Custom', value: 'custom' },
            ]}
            value={engine.canvas}
            onChange={engine.onCanvas}
            aria-label="Canvas"
          />
          <Departure field="canvas" was={engine.was.canvas} onReset={engine.onResetField} />
        </Line>
        {engine.canvas === 'custom' ? (
          <CustomCanvas size={engine.canvasSize} onCommit={engine.onCustomSize} />
        ) : (
          <Note>
            {engine.canvasSize.width}×{engine.canvasSize.height} · {megapixels} MP
          </Note>
        )}
      </Cell>,
      engine.draftAvailable ? 'Draft explores a shot cheaply; render the keeper at the trained canvas.' : 'The canvas the card was trained at, or exact edges.',
    ],
    ...(engine.settings === undefined ? [] : settingRows(engine.settings, engine.was, engine.onResetField, listing, setListing)),
  ];
  return (
    <Tier>
      {rows.map(([field, control, hint]) => (
        <Row key={field}>
          <Label>{TITLES[field]}</Label>
          {hint === undefined ? (
            control
          ) : (
            <Cell>
              {control}
              <Hint>{hint}</Hint>
            </Cell>
          )}
        </Row>
      ))}
      <Foot>
        <Cost aria-label="Estimate">
          {engine.estimate ?? 'no estimate on this lane'}
          {changes > 0 && engine.presetEstimate !== null && engine.presetEstimate !== engine.estimate && <span> · was {engine.presetEstimate}</span>}
        </Cost>
        <Reset type="button" disabled={changes === 0} onClick={onReset}>
          Reset to preset
        </Reset>
      </Foot>
    </Tier>
  );
};

/**
 * The Quality preset and the engine tier it unfolds into.
 *
 * The preset stays selected when the shot departs from it: each changed
 * field shows what the preset had and a way back to it, the preset carries a
 * dot, and choosing it again (or Reset to preset) clears every change. The
 * cost moves with every edit, so the price of a change is read where it is
 * made rather than after the render.
 */
export const QualityEditor = ({ presets, preset, onPreset, onReset, summary, engine, defaultOpen = false, 'data-testid': testId }: QualityEditorProps) => {
  const changes = engine === undefined ? 0 : Object.keys(engine.was).length;
  const [open, setOpen] = useState(defaultOpen || changes > 0);
  const tierId = useId();
  return (
    <Root data-testid={testId}>
      {/* A block around the control keeps it its own width in the column. */}
      <div>
        <SegmentedControl options={presets.map((option) => ({ label: option.title, value: option.name }))} value={preset} onChange={onPreset} onReselect={onPreset} departed={changes > 0} aria-label="Quality" />
      </div>
      <Summary>
        <span>{summary}</span>
        {engine !== undefined && (
          <Disclosure
            type="button"
            aria-expanded={open}
            aria-controls={tierId}
            onClick={() => {
              setOpen((current) => !current);
            }}
          >
            <Chevron $open={open} aria-hidden>
              ›
            </Chevron>
            engine{changes > 0 ? ` · ${String(changes)} change${changes === 1 ? '' : 's'}` : ''}
          </Disclosure>
        )}
      </Summary>
      {engine !== undefined && open && (
        <div id={tierId}>
          <EngineTier engine={engine} onReset={onReset} />
        </div>
      )}
    </Root>
  );
};
