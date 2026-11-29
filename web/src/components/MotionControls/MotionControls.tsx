import { useRef, useState, type ChangeEvent } from 'react';
import styled from 'styled-components';
import { NumberField } from '../NumberField';
import { motionPathFile, useMotionPathsStore } from '../../state/motion-paths';
import { Button } from '../Button';
import { uploadMotionPaths } from '../../state/motion-upload';
import type { MotionControlsProps } from './MotionControls.types';

const Root = styled.fieldset`display: grid; gap: ${({ theme }) => theme.space[3]}; min-width: 0; margin: 0; padding: ${({ theme }) => theme.space[4]}; border: 1px solid ${({ theme }) => theme.color.line.control}; border-radius: ${({ theme }) => theme.radius.md};`;
const Field = styled.label`display: grid; gap: ${({ theme }) => theme.space[2]}; min-width: 0;`;
const Select = styled.select`width: 100%; min-width: 0; padding: 8px; border: 1px solid ${({ theme }) => theme.color.line.control}; border-radius: ${({ theme }) => theme.radius.md}; background: ${({ theme }) => theme.color.surface.raised}; color: ${({ theme }) => theme.color.text.heading}; font: inherit;`;
const Note = styled.p`margin: 0; color: ${({ theme }) => theme.color.text.label}; font-size: ${({ theme }) => theme.font.size.caption}; line-height: 1.5;`;
const Grid = styled.div`display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: ${({ theme }) => theme.space[3]};`;
const Preview = styled.svg.attrs<{ $ratio: number }>(({ $ratio }) => ({ style: { aspectRatio: String($ratio), width: `min(100%, ${String(240 * $ratio)}px)` } }))`max-height: 240px; justify-self: center; background: ${({ theme }) => theme.color.surface.raised}; border: 1px solid ${({ theme }) => theme.color.line.control}; border-radius: ${({ theme }) => theme.radius.md}; color: ${({ theme }) => theme.color.foxlight};`;
const FileInput = styled.input`display: none;`;
const defaults = { adapter_strength: 1, guide_strength: 1 } as const;
const strengthIn = (minimum: number, maximum: number) => (text: string): number | null | undefined => {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= minimum && value <= maximum ? value : undefined;
};

/** Import full-timeline paths as media instead of embedding coordinates in a shot. */
export const MotionControls = ({ value, assets, references, onChange, onSource, frames = 25, previewUrl, previewRatio = 1 }: MotionControlsProps) => {
  const settings = value ?? defaults;
  const input = useRef<HTMLInputElement>(null);
  const paths = useMotionPathsStore((state) => state.paths);
  const draft = useMotionPathsStore((state) => state.draft);
  const opening = references.find((item) => item.role === 'first_frame');
  const save = async (file: File): Promise<void> => {
    onChange(settings);
    setUploading(true); setNotice(null);
    try { const digest = await uploadMotionPaths(file); if (digest === null) setNotice('Saved to the library. The shot changed; select the paths again to use them.'); }
    catch (error: unknown) { setNotice(error instanceof Error ? error.message : 'The path import did not finish.'); }
    finally { setUploading(false); }
  };
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const importPaths = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    await save(file);
  };
  return <Root>
    <legend>Motion paths</legend>
    <Note>Choose a start frame and paths covering every output frame. Motion uses one fixed eight-step stage; paths describe the final canvas on its 64-pixel grid.</Note>
    <Field>Opening image<Select aria-label="Motion opening image" value={references.find((item) => item.role === 'first_frame')?.sha256 ?? ''} onChange={(event) => { onSource('first_frame', assets.find((item) => item.kind === 'image' && item.sha256 === event.target.value) ?? null); onChange(settings); }}>
      <option value="">Choose a start frame</option>{assets.filter((item) => item.kind === 'image').map((item) => <option key={item.sha256} value={item.sha256}>{item.label ?? item.sha256.slice(0, 10)}</option>)}
    </Select></Field>
    <Field>Motion paths<Select aria-label="Motion path asset" value={references.find((item) => item.role === 'motion_tracks')?.sha256 ?? ''} onChange={(event) => { onSource('motion_tracks', assets.find((item) => item.kind === 'data' && item.sha256 === event.target.value) ?? null); onChange(settings); }}>
      <option value="">Choose imported paths</option>{assets.filter((item) => item.kind === 'data').map((item) => <option key={item.sha256} value={item.sha256}>{item.label ?? item.sha256.slice(0, 10)}</option>)}
    </Select></Field>
    <Note>Create straight paths from their start and end positions, or import detailed paths below. Horizontal and vertical positions are percentages of the final canvas; top left is zero.</Note>
    <Preview $ratio={previewRatio} viewBox={`0 0 ${String(previewRatio * 100)} 100`} role="img" aria-label="Motion path preview">
      {opening !== undefined && previewUrl !== undefined && <image href={previewUrl(opening.sha256)} width={previewRatio * 100} height="100" preserveAspectRatio="xMidYMid slice" />}
      {[...paths, draft].map((path, index) => <g key={index} opacity={index === paths.length ? 0.55 : 1}><line x1={path.start.x * 100 * previewRatio} y1={path.start.y * 100} x2={path.end.x * 100 * previewRatio} y2={path.end.y * 100} stroke="currentColor" strokeWidth="1" /><circle cx={path.start.x * 100 * previewRatio} cy={path.start.y * 100} r="2" fill="currentColor" /><circle cx={path.end.x * 100 * previewRatio} cy={path.end.y * 100} r="2" fill="none" stroke="currentColor" /></g>)}
    </Preview>
    <Grid>{(['start', 'end'] as const).flatMap((end) => (['x', 'y'] as const).map((axis) => <Field key={`${end}-${axis}`}>{end === 'start' ? 'Start' : 'End'} {axis === 'x' ? 'horizontal' : 'vertical'} (%)<NumberField label={`Motion ${end} ${axis}`} value={draft[end][axis] * 100} parse={strengthIn(0, 100)} onCommit={(value) => { if (value !== null) useMotionPathsStore.getState().setDraft({ ...draft, [end]: { ...draft[end], [axis]: value / 100 } }); }} /></Field>))}</Grid>
    <Button disabled={paths.length >= 16 || uploading} onClick={() => { useMotionPathsStore.getState().add(); onSource('motion_tracks', null); onChange(settings); }}>Add path</Button>
    <Grid>{paths.map((_, index) => <Button key={index} onClick={() => { useMotionPathsStore.getState().remove(index); onSource('motion_tracks', null); onChange(settings); }}>Remove path {index + 1}</Button>)}</Grid>
    <Button disabled={paths.length === 0 || uploading || opening === undefined} onClick={() => { try { const file = motionPathFile(paths, frames); void save(file); } catch (error: unknown) { setNotice(error instanceof Error ? error.message : 'The paths could not be saved.'); } }}>Use {paths.length} {paths.length === 1 ? 'path' : 'paths'} · {frames} frames</Button>
    <Button disabled={uploading} onClick={() => { input.current?.click(); }}>{uploading ? 'Importing paths…' : 'Import detailed paths'}</Button>
    <FileInput ref={input} type="file" aria-label="Import motion paths" accept="application/json,.json" disabled={uploading} onChange={(event) => { void importPaths(event); }} />
    <Note>Path files use version 1 JSON with up to 16 normalized paths, one position per frame on the 8n+1 timeline, and at most 4 MiB. Import validates their contents; submission checks the planned frame count.</Note>
    <Field>Guide influence<NumberField label="Motion guide influence" value={settings.guide_strength ?? 1} parse={strengthIn(0, 1)} onCommit={(strength) => { onChange({ ...settings, guide_strength: strength ?? 1 }); }} /></Field>
    <Field>Adapter influence<NumberField label="Motion adapter influence" value={settings.adapter_strength ?? 1} parse={strengthIn(0.01, 2)} onCommit={(strength) => { onChange({ ...settings, adapter_strength: strength ?? 1 }); }} /></Field>
    {notice !== null && <Note role="status">{notice}</Note>}
  </Root>;
};
