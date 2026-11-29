import styled from 'styled-components';
import { NumberField } from '../NumberField';
import type { UnionControlsProps } from './UnionControls.types';

const Root = styled.fieldset`
  display: grid;
  gap: ${({ theme }) => theme.space[3]};
  min-width: 0;
  margin: 0;
  padding: ${({ theme }) => theme.space[4]};
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.md};
`;
const Field = styled.label`
  display: grid;
  gap: ${({ theme }) => theme.space[2]};
  min-width: 0;
`;
const Select = styled.select`
  width: 100%;
  min-width: 0;
  padding: 8px;
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface.raised};
  color: ${({ theme }) => theme.color.text.heading};
  font: inherit;
`;
const Note = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.color.text.label};
  font-size: ${({ theme }) => theme.font.size.caption};
  line-height: 1.5;
`;
const Toggle = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
`;
const defaults = { guide: 'edges', preprocessed: false, adapter_strength: 1, guide_strength: 1 } as const;
const parseStrength = (minimum: number, maximum: number) => (text: string): number | null | undefined => {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= minimum && value <= maximum ? value : undefined;
};

/** Offer native guide extraction and explicitly prepared inputs from card truth. */
export const UnionControls = ({ engine, mode, value, assets, references, onChange, onSource }: UnionControlsProps) => {
  const settings = value ?? defaults;
  const selected = references.find((reference) => reference.role === 'control');
  const available = (engine.union_guides ?? []).filter((guide) => (guide.modes ?? []).length === 0 || (guide.modes ?? []).includes(mode)).map((guide) => guide.kind);
  return <Root>
    <legend>Follow a clip · Union</legend>
    <Note>Follow the poses, depth or edges of a clip. Use the same {engine.fps} fps, frame count and canvas as this render; both canvas edges must be multiples of 128. An opening image is optional.</Note>
    <Field>Guide clip<Select aria-label="Union guide clip" value={selected?.sha256 ?? ''} onChange={(event) => {
      const asset = assets.find((item) => item.kind === 'video' && item.sha256 === event.target.value) ?? null;
      onSource('control', asset);
      onChange(asset === null ? null : settings);
    }}>
      <option value="">No guide clip</option>
      {assets.filter((asset) => asset.kind === 'video').map((asset) => <option key={asset.sha256} value={asset.sha256}>{asset.label ?? asset.sha256.slice(0, 10)}</option>)}
    </Select></Field>
    {/* Until a guide clip is chosen, Union is not on, so its settings wait. */}
    {value != null && <>
    <Toggle><input type="checkbox" aria-label="Prepared Union guide" checked={settings.preprocessed ?? false} onChange={(event) => { onChange({ ...settings, preprocessed: event.target.checked }); }} />The clip is already a prepared guide</Toggle>
    <Note>Enable this only for a pose, depth or edge map prepared elsewhere. Ordinary video uses this pack's available guide processors.</Note>
    <Field>Follow<Select aria-label="Union guide kind" value={settings.guide ?? 'edges'} onChange={(event) => {
      const guide = event.target.value;
      if (guide === 'pose' || guide === 'depth' || guide === 'edges') onChange({ ...settings, guide });
    }}>
      {(['edges', 'depth', 'pose'] as const).map((guide) => <option key={guide} value={guide} disabled={!settings.preprocessed && !available.includes(guide)}>{guide === 'edges' ? 'Edges' : guide === 'depth' ? 'Depth' : 'Pose'}</option>)}
    </Select></Field>
    {!settings.preprocessed && available.length === 0 && <Note>This pack needs a prepared guide for this mode.</Note>}
      <Field>Guide influence<NumberField label="Union guide influence" value={settings.guide_strength ?? 1} parse={parseStrength(0, 1)} onCommit={(strength) => { onChange({ ...settings, guide_strength: strength ?? 1 }); }} /></Field>
      <Field>Adapter influence<NumberField label="Union adapter influence" value={settings.adapter_strength ?? 1} parse={parseStrength(0.01, 2)} onCommit={(strength) => { onChange({ ...settings, adapter_strength: strength ?? 1 }); }} /></Field>
    </>}
  </Root>;
};
