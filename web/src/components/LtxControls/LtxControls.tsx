import { frameCount } from '../LengthSlider/frames';
import styled from 'styled-components';
import { NumberField } from '../NumberField';
import { MotionControls } from '../MotionControls';
import { UnionControls } from '../UnionControls';
import { InpaintControls } from '../InpaintControls';
import type { LtxControlsProps } from './LtxControls.types';
import type { WorkflowDraft } from '../../state/composer.types';
import { clipFactsWord } from '../clipFacts';
import { AddFile } from '../AddFile';
import { addAndUse } from '../../state/add-and-use';
import { useAssetsStore } from '../../state';

const Root = styled.section`
  display: grid;
  gap: ${({ theme }) => theme.space[4]};
  color: ${({ theme }) => theme.color.text.body};
`;
const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: ${({ theme }) => theme.space[4]};
`;
const Field = styled.label`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[2]};
  min-width: 0;
  font-size: ${({ theme }) => theme.font.size.bodySm};
`;
const Select = styled.select`
  min-width: 0;
  max-width: 100%;
  padding: 8px;
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface.raised};
  color: ${({ theme }) => theme.color.text.heading};
  font: inherit;
`;
const Text = styled.textarea`
  box-sizing: border-box;
  width: 100%;
  min-height: 64px;
  resize: vertical;
  padding: 8px;
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface.raised};
  color: ${({ theme }) => theme.color.text.heading};
  font: inherit;
`;
const Input = styled.input`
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
const Button = styled.button`
  justify-self: start;
  padding: 6px 10px;
  border: 1px solid ${({ theme }) => theme.color.line.control};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface.raised};
  color: ${({ theme }) => theme.color.text.heading};
  cursor: pointer;
`;

const numberIn = (minimum: number, maximum: number, integer = false) => (text: string): number | null | undefined => {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= minimum && value <= maximum && (!integer || Number.isInteger(value)) ? value : undefined;
};
/** A fixed step schedule in plain words: `8 steps, then 3 refining steps`. */
const scheduleWord = (stages: readonly number[], doubled: boolean): string => {
  const [base, ...refining] = stages;
  const refine = refining.reduce((sum, steps) => sum + steps, 0);
  const extra = doubled ? ', and 4 more to double the frame rate' : '';
  return base === undefined ? '' : `This card uses a fixed schedule: ${String(base)} steps${refine > 0 ? `, then ${String(refine)} refining steps` : ''}${extra}.`;
};
const pipelineName = (pipeline: string): string => ({ distilled_two_stage: 'Distilled · two stages', dev_two_stage: 'Dev · two stages', hq_two_stage: 'High quality · two stages', retake: 'Retake a region', extend: 'Extend a clip', motion_tracks: 'Motion paths', inpaint: 'Inpaint or expand a clip', dfr: 'Detailing with DFR' })[pipeline] ?? pipeline;

/** LTX workflow controls come only from the selected card's published metadata. */
export const LtxControls = ({ engine, mode, value, onChange, steps, onSteps, size, onSize, assets, references, onSource, seconds, assetUrl, aspect }: LtxControlsProps) => {
  const uploading = useAssetsStore((state) => state.uploading);
  const dimensions = size?.split('x') ?? aspect?.split(':') ?? ['1', '1'];
  const ratio = Number(dimensions[0]) / Number(dimensions[1]);
  const previewRatio = Number.isFinite(ratio) && ratio > 0 && ratio <= 32 ? ratio : 1;
  const editing = value.editing ?? null;
  const pipeline = value.pipeline ?? (value.inpainting != null ? 'inpaint' : undefined) ?? editing?.operation ?? (engine.motion_tracks === true && !engine.pipelines?.includes('distilled_two_stage') ? 'motion_tracks' : undefined) ?? (engine.transformer_variant === 'dev' ? 'dev_two_stage' : 'distilled_two_stage');
  const sourceMode = editing !== null || value.audio_conditioning != null || value.inpainting != null ? 'ref2va' : mode;
  const patch = (change: Partial<WorkflowDraft>): void => { onChange({ ...value, ...change }); };
  // Returning from a source-only workflow removes its structural inputs.
  // Offer generation for the remaining image anchors instead of trapping the
  // operator in ref2va after they select inpainting or temporal editing.
  const generationMode = value.inpainting != null || editing !== null ? references.some((reference) => reference.role === 'first_frame' || reference.role === 'last_frame' || reference.role === 'keyframe') ? 'fl2va' : 't2va' : sourceMode;
  const offered = (engine.pipelines ?? []).filter((candidate) => (engine.pipeline_modes?.[candidate] ?? []).includes(candidate === 'retake' || candidate === 'extend' || candidate === 'inpaint' ? 'ref2va' : generationMode));
  // The list always holds the workflow the shot renders with, so the select
  // never shows one workflow while the shot carries another.
  const pipelines = offered.includes(pipeline) || !(engine.pipelines ?? []).includes(pipeline) ? offered : [...offered, pipeline];
  const audioReference = references.find((reference) => reference.role === 'reference' && reference.kind === 'audio');
  const videoSource = references.find((reference) => reference.role === 'source');
  const scenes = value.prompt_relay?.segments ?? [];
  const sourceConditioned = editing !== null || value.audio_conditioning != null || value.union_control != null || value.motion_tracks != null || value.inpainting != null || pipeline === 'motion_tracks' || pipeline === 'inpaint';
  const defaults = engine.pipeline_defaults?.[pipeline];
  const guidance = value.guidance ?? defaults?.guidance ?? engine.guidance;
  return (
    <Root aria-label="LTX-2.5 settings">
      <Note>Describe the subject, action, camera movement and sound in natural language. Image anchors guide a frame; source audio and video editing use their own workflows.</Note>
      {/* Each panel shows only on its own workflow, so touching one never
          switches the workflow behind the person's back. */}
      {engine.motion_tracks === true && pipeline === 'motion_tracks' && <MotionControls previewRatio={previewRatio} frames={frameCount(seconds ?? engine.default_seconds, engine.fps, { multiple: engine.frame_grid_multiple ?? 8, offset: engine.frame_grid_offset ?? 1 })} previewUrl={assetUrl} value={value.motion_tracks} assets={assets} references={references} onSource={onSource} onChange={(motion) => {
        patch({ motion_tracks: motion, pipeline: 'motion_tracks', decoder: 'convolutional', union_control: null, inpainting: null, audio_conditioning: null, editing: null, prompt_relay: null, generated_keyframe_interval: null, temporal_upscalings: 0, duration: 'fixed', duration_min_seconds: null, guidance: null, negative_prompt: null });
      }} />}
      {engine.union_control === true && pipeline === 'distilled_two_stage' && editing === null && value.inpainting == null && value.audio_conditioning == null && <UnionControls engine={engine} mode={mode} value={value.union_control} assets={assets} references={references} onSource={onSource} onChange={(control) => {
        patch({ union_control: control, motion_tracks: null, ...(control == null ? {} : { pipeline: 'distilled_two_stage', decoder: 'convolutional', inpainting: null, audio_conditioning: null, editing: null, prompt_relay: null, generated_keyframe_interval: null, temporal_upscalings: 0, duration: 'fixed', duration_min_seconds: null, guidance: null, negative_prompt: null }) });
      }} />}
      <Grid>
        <Field>Workflow
          <Select aria-label="LTX workflow" value={pipeline} onChange={(event) => {
            const chosen = (engine.pipelines ?? []).find((candidate) => candidate === event.target.value);
            if (chosen === undefined) return;
            if (chosen !== 'motion_tracks' && value.motion_tracks != null) onSource('motion_tracks', null);
            const edit = chosen === 'retake' || chosen === 'extend';
            const sourceWorkflow = edit || chosen === 'inpaint';
            if (chosen !== 'distilled_two_stage' && value.union_control != null) onSource('control', null);
            // Leaving a retake or an extension sets its source clip aside.
            if (editing !== null && !edit) onSource('source', null);
            patch({ pipeline: chosen, motion_tracks: chosen === 'motion_tracks' ? value.motion_tracks ?? { adapter_strength: 1, guide_strength: 1 } : null, temporal_upscalings: chosen === 'dfr' ? value.temporal_upscalings ?? 0 : 0, ...(chosen === 'dfr' ? { duration: 'fixed', duration_min_seconds: null } : {}), editing: edit ? { operation: chosen, ...(chosen === 'retake' ? { start_seconds: 0, end_seconds: 1 } : {}) } : null,
              inpainting: chosen === 'inpaint' ? value.inpainting ?? { left: 0, top: 0 } : null, guidance: null, ...(chosen === 'distilled_two_stage' ? {} : { union_control: null }), ...(sourceWorkflow ? { decoder: 'convolutional', audio_conditioning: null, duration: 'fixed', duration_min_seconds: null, generated_keyframe_interval: null, prompt_relay: null } : {}) });
          }}>
            {pipelines.map((candidate) => <option key={candidate} value={candidate}>{pipelineName(candidate)}</option>)}
          </Select>
        </Field>
        <Field>Video decoder
          <Select aria-label="LTX decoder" value={value.decoder ?? 'convolutional'} onChange={(event) => {
            const decoder = (engine.decoders ?? []).find((candidate) => candidate === event.target.value);
            if (decoder !== undefined) patch({ decoder });
          }}>
            {(engine.decoders ?? []).filter((decoder) => (engine.decoder_modes?.[decoder] ?? []).includes(sourceMode) && (pipeline !== 'inpaint' || decoder === 'convolutional')).map((decoder) => <option key={decoder} value={decoder}>{decoder === 'diffusion' ? 'Diffusion' : 'Standard'}</option>)}
          </Select>
        </Field>
        <Field>Frame size
          <Input aria-label="LTX frame size" value={size ?? ''} placeholder={`${String(engine.trained_short_edge)}x${String(engine.trained_short_edge)}`} onChange={(event) => {
            // "512×512", "512 x 512" and "512X512" all mean the frame the plan readout writes as 512×512.
            onSize(event.target.value.replace(/\s*[×xX*]\s*/, 'x').replace(/\s+/g, '') || null);
          }} />
          <Note>Width × height in pixels, such as {String(engine.trained_short_edge)}x{String(engine.trained_short_edge)}: each a multiple of {value.union_control != null ? 128 : pipeline === 'inpaint' ? 64 : engine.canvas_multiple} px, the short edge at least {pipeline === 'inpaint' ? Math.max(128, engine.min_short_edge ?? 128) : engine.min_short_edge ?? engine.canvas_multiple} px{pipeline === 'inpaint' ? ', neither over 4096 px' : ''}.</Note>
        </Field>
        {engine.transformer_variant === 'dev' && <Field>Base steps<NumberField label="LTX base steps" value={steps} placeholder={String(defaults?.base_steps ?? engine.default_steps)} parse={numberIn(1, 100, true)} onCommit={onSteps} unit="steps" range="1 to 100 steps" /></Field>}
      </Grid>
      {engine.inpainting === true && pipeline === 'inpaint' && <InpaintControls fps={engine.fps} minShortEdge={engine.min_short_edge} value={value.inpainting ?? { left: 0, top: 0 }} size={size} assets={assets} references={references} assetUrl={assetUrl} onSize={onSize} onSource={onSource} onChange={(inpainting) => { patch({ inpainting, pipeline: 'inpaint' }); }} />}
      {pipeline === 'hq_two_stage' && <Note>High quality guides the first stage with your prompt and refines the picture in a second stage. Time estimates come from earlier complete renders on the same machine.</Note>}
      {engine.transformer_variant === 'distilled' && editing === null && pipeline !== 'motion_tracks' && pipeline !== 'inpaint' && <Note>{scheduleWord(defaults?.sampling_stage_steps ?? engine.sampling_stage_steps ?? [engine.default_steps], value.temporal_upscalings === 1)} Time estimates come from earlier complete renders on the same machine.</Note>}
      {pipeline === 'dfr' && <Grid><Field>Motion detail<Select aria-label="DFR motion detail" value={value.temporal_upscalings ?? 0} onChange={(event) => { patch({ temporal_upscalings: event.target.value === '1' ? 1 : 0 }); }}><option value="0">Standard frame rate</option>{engine.temporal_upscaling === true && (engine.temporal_upscaling_modes ?? []).includes(sourceMode) && <option value="1">Double frame rate · temporal refinement</option>}</Select><Note>Temporal refinement adds frames between existing frames and keeps the same motion duration and audio.</Note></Field></Grid>}
      {engine.audio_conditioning === true && editing === null && value.union_control == null && value.motion_tracks == null && pipeline !== 'motion_tracks' && pipeline !== 'inpaint' && <Grid>
        <Field>Source audio<Select aria-label="LTX source audio" value={audioReference?.sha256 ?? ''} onChange={(event) => {
          const asset = assets.find((item) => item.sha256 === event.target.value && item.kind === 'audio') ?? null;
          onSource('reference', asset);
          patch({ audio_conditioning: asset === null ? null : { start_seconds: 0 }, ...(asset === null ? {} : { pipeline: 'distilled_two_stage', temporal_upscalings: 0, duration: 'fixed', duration_min_seconds: null, generated_keyframe_interval: null, prompt_relay: null }) });
        }}><option value="">No source audio</option>{assets.filter((asset) => asset.kind === 'audio').map((asset) => <option key={asset.sha256} value={asset.sha256}>{asset.label ?? asset.sha256.slice(0, 10)}</option>)}</Select></Field>
        {!assets.some((asset) => asset.kind === 'audio') && <AddFile label="Add a sound" accept="audio/*" busy={uploading > 0} onFiles={(files) => { void addAndUse(files, 'audio', (asset) => { onSource('reference', asset); patch({ audio_conditioning: { start_seconds: 0 }, pipeline: 'distilled_two_stage', temporal_upscalings: 0, duration: 'fixed', duration_min_seconds: null, generated_keyframe_interval: null, prompt_relay: null }); }); }} />}
        {value.audio_conditioning != null && <Field>Use the sound from<NumberField label="Audio segment start" value={value.audio_conditioning.start_seconds ?? 0} parse={numberIn(0, 120)} onCommit={(start) => { patch({ audio_conditioning: { start_seconds: start ?? 0 } }); }} unit="s" range="0 to 120 s" /></Field>}
      </Grid>}
      {editing !== null && <Grid>
        <Field>Source video<Select aria-label="LTX source video" value={videoSource?.sha256 ?? ''} onChange={(event) => { onSource('source', assets.find((asset) => asset.sha256 === event.target.value && asset.kind === 'video') ?? null); }}><option value="">Choose an uploaded clip</option>{assets.filter((asset) => asset.kind === 'video').map((asset) => <option key={asset.sha256} value={asset.sha256}>{asset.label ?? asset.sha256.slice(0, 10)}</option>)}</Select></Field>
        {!assets.some((asset) => asset.kind === 'video') && <AddFile label="Add a source clip" accept="video/mp4" busy={uploading > 0} onFiles={(files) => { void addAndUse(files, 'video', (asset) => { onSource('source', asset); }); }} />}
        {clipFactsWord(assets.find((asset) => asset.sha256 === videoSource?.sha256)) !== undefined && <Note>{`Source clip: ${clipFactsWord(assets.find((asset) => asset.sha256 === videoSource?.sha256)) ?? ''}. Choosing it sets the length${editing.operation === 'extend' ? ' past it' : ''} and the frame size to match.`}</Note>}
        {editing.operation === 'retake' && <>
          <Field>Retake from<NumberField label="Retake start" value={editing.start_seconds ?? 0} parse={numberIn(0, 120)} onCommit={(start) => { patch({ editing: { ...editing, start_seconds: start ?? 0 } }); }} unit="s" range="0 to 120 s" /></Field>
          <Field>Retake until<NumberField label="Retake end" value={editing.end_seconds ?? 1} parse={numberIn(0.001, 121)} onCommit={(end) => { patch({ editing: { ...editing, end_seconds: end ?? 1 } }); }} unit="s" range="up to 121 s" /></Field>
          <Field><span>Retake audio</span><Select aria-label="Retake audio" value={editing.regenerate_audio === false ? 'preserve' : 'regenerate'} onChange={(event) => { patch({ editing: { ...editing, regenerate_audio: event.target.value === 'regenerate' } }); }}><option value="regenerate">Regenerate the region's audio</option><option value="preserve">Preserve the source audio</option></Select></Field>
        </>}
        {editing.operation === 'retake' && (editing.end_seconds ?? 1) <= (editing.start_seconds ?? 0) && <Note role="status">The retake must end after it starts.</Note>}
        <Note>Set the frame size to the source clip's width and height. The length is the whole output clip's.</Note>
      </Grid>}
      {guidance != null && editing === null && <>
        <Note>How closely the picture and the sound follow your prompt, how steady motion stays, and how tightly sound keeps to picture. Higher follows more closely; blank keeps the card's value.</Note>
        <Grid>{([['video_cfg', 'Picture follows the prompt', 1, 100], ['audio_cfg', 'Sound follows the prompt', 1, 100], ['stg_scale', 'Motion coherence', 0, 10], ['modality_scale', 'Sound sync', 1, 10]] as const).map(([name, label, low, high]) => <Field key={name}>{label}<NumberField label={label} value={value.guidance?.[name] ?? null} placeholder={String(guidance[name])} parse={numberIn(low, high)} range={`${String(low)} to ${String(high)}`} onCommit={(number) => { patch({ guidance: { ...guidance, [name]: number ?? defaults?.guidance?.[name] ?? engine.guidance?.[name] ?? low } }); }} /></Field>)}</Grid>
        <Field>Negative prompt<Text aria-label="LTX negative prompt" maxLength={8000} value={value.negative_prompt ?? ''} onChange={(event) => { patch({ negative_prompt: event.target.value || null }); }} /></Field>
      </>}
      {!sourceConditioned && <Grid>
        {engine.generated_keyframes === true && <Field>Generated keyframe every<NumberField label="Generated keyframe interval" value={value.generated_keyframe_interval ?? null} placeholder={pipeline === 'dfr' ? '24' : 'off'} parse={numberIn(1, 1024, true)} onCommit={(interval) => { patch({ generated_keyframe_interval: interval }); }} unit="frames" range="1 to 1024 frames, or blank for off" /></Field>}
        {pipeline !== 'dfr' && engine.automatic_duration === true && (engine.automatic_duration_modes ?? []).includes(mode) && <>
          <Field>Duration<Select aria-label="LTX duration" value={value.duration ?? 'fixed'} onChange={(event) => { patch({ duration: event.target.value === 'auto' ? 'auto' : 'fixed', duration_min_seconds: null }); }}><option value="fixed">Fixed length</option><option value="auto" disabled={scenes.length > 0}>Automatic, within clip length</option></Select></Field>
          {value.duration === 'auto' && <Field>Minimum duration<NumberField label="Minimum duration" value={value.duration_min_seconds ?? null} placeholder={String(engine.min_seconds ?? engine.default_seconds)} parse={numberIn(engine.min_seconds ?? 1, engine.max_seconds ?? 120, true)} onCommit={(minimum) => { patch({ duration_min_seconds: minimum }); }} unit="s" range={`${String(engine.min_seconds ?? 1)} to ${String(engine.max_seconds ?? 120)} s`} /></Field>}
        </>}
      </Grid>}
      {engine.prompt_relay === true && !sourceConditioned && value.duration !== 'auto' && <>
        {scenes.map((scene, index) => <Field key={index}>Scene {index + 1}
          <Text aria-label={`Scene ${String(index + 1)} prompt`} maxLength={8000} value={scene.prompt} onChange={(event) => { patch({ prompt_relay: { segments: scenes.map((item, at) => at === index ? { ...item, prompt: event.target.value } : item) } }); }} />
          <NumberField label={`Scene ${String(index + 1)} relative length`} value={scene.length} parse={numberIn(1, 120, true)} onCommit={(length) => { patch({ prompt_relay: { segments: scenes.map((item, at) => at === index ? { ...item, length: length ?? 1 } : item) } }); }} />
        </Field>)}
        {scenes.length < 8 && <Button type="button" onClick={() => { patch({ prompt_relay: { segments: scenes.length === 0 ? [{ prompt: '', length: 1 }, { prompt: '', length: 1 }] : [...scenes, { prompt: '', length: 1 }] } }); }}>Add scene prompts</Button>}
        {scenes.length > 0 && <Button type="button" onClick={() => { patch({ prompt_relay: null }); }}>Clear scene prompts</Button>}
      </>}
    </Root>
  );
};
