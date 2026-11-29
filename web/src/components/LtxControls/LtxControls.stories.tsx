import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { LtxControls } from './LtxControls';
import { Stage } from '../../stories/helpers';
import type { WorkflowDraft } from '../../state/composer.types';

const meta = {
  title: 'Compose/LtxControls', component: LtxControls,
  args: {
    engine: { model: 'ltx-distilled', family: 'ltx-2.5', display_name: 'LTX-2.5', transformer_variant: 'distilled', default_steps: 8, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, min_short_edge: 128, default_seconds: 1, fps: 24,
      pipelines: ['distilled_two_stage', 'retake', 'extend'], pipeline_modes: { distilled_two_stage: ['t2va', 'fl2va', 'ref2va'], retake: ['ref2va'], extend: ['ref2va'] },
      decoders: ['convolutional'], decoder_modes: { convolutional: ['t2va', 'fl2va', 'ref2va'] }, generated_keyframes: true, audio_conditioning: true, prompt_relay: true, sampling_stage_steps: [8, 3] },
    mode: 't2va', value: {}, steps: null, size: null, assets: [], references: [],
    onChange: () => undefined, onSteps: () => undefined, onSize: () => undefined, onSource: () => undefined,
  },
  decorators: [(Story) => <Stage $width="min(720px, calc(100vw - 32px))">{Story()}</Stage>],
} satisfies Meta<typeof LtxControls>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Native distilled settings without unimplemented decoder or H3 choices. */
export const Distilled: Story = { render: (args) => { const [value, setValue] = useState<WorkflowDraft>({}); return <LtxControls {...args} value={value} onChange={setValue} />; } };
/** The selected dev artifact exposes guidance instead of distilled step controls. */
export const Dev: Story = { args: { engine: { ...meta.args.engine, transformer_variant: 'dev', default_steps: 20, pipelines: ['dev_two_stage'], pipeline_modes: { dev_two_stage: ['t2va', 'fl2va'] }, guidance: { video_cfg: 3, audio_cfg: 7, stg_scale: 0, modality_scale: 1 } } } };
/** A source-video retake carries its temporal region and audio preservation. */
export const Retake: Story = { args: { mode: 'ref2va', value: { pipeline: 'retake', editing: { operation: 'retake', start_seconds: 0, end_seconds: 1, regenerate_audio: false } } } };
/** Scene prompts occupy ordered relative portions of the fixed timeline. */
export const Scenes: Story = { args: { value: { prompt_relay: { segments: [{ prompt: 'A fox walks across the meadow.', length: 2 }, { prompt: 'The fox pauses as the camera moves closer.', length: 1 }] } } } };

/** DFR can add a temporal refinement pass when the exact upscaler is selected. */
export const Dfr: Story = { args: { engine: { ...meta.args.engine, pipelines: ['distilled_two_stage', 'dfr'], pipeline_modes: { distilled_two_stage: ['t2va', 'fl2va'], dfr: ['t2va', 'fl2va'] }, temporal_upscaling: true, temporal_upscaling_modes: ['t2va', 'fl2va'] }, value: { pipeline: 'dfr' } }, render: (args) => { const [value, setValue] = useState<WorkflowDraft>(args.value); return <LtxControls {...args} value={value} onChange={setValue} />; } };

/** HQ owns its base-step and guidance defaults independently of the dev workflow. */
export const Hq: Story = { args: { engine: { ...meta.args.engine, transformer_variant: 'dev', default_steps: 30, audio_conditioning: false, prompt_relay: false, generated_keyframes: false, editing: [], pipelines: ['dev_two_stage', 'hq_two_stage'], pipeline_modes: { dev_two_stage: ['t2va', 'fl2va'], hq_two_stage: ['t2va', 'fl2va'] }, guidance: { video_cfg: 3, audio_cfg: 7, stg_scale: 0, modality_scale: 1 }, pipeline_defaults: { hq_two_stage: { base_steps: 15, sampler: 'res2s', sampling_stage_steps: [15, 3], guidance: { video_cfg: 3, audio_cfg: 7, stg_scale: 0, modality_scale: 3 } } } }, value: { pipeline: 'hq_two_stage' } }, render: (args) => { const [value, setValue] = useState<WorkflowDraft>(args.value); const [steps, setSteps] = useState<number | null>(args.steps); return <LtxControls {...args} value={value} steps={steps} onSteps={setSteps} onChange={(next) => { if (next.pipeline !== value.pipeline) setSteps(null); setValue(next); }} />; } };

/** A Motion pack keeps generated audio while excluding incompatible source-audio controls. */
export const Motion: Story = { args: { engine: { ...meta.args.engine, motion_tracks: true, pipelines: ['motion_tracks'], pipeline_modes: { motion_tracks: ['fl2va'] } }, mode: 'fl2va', value: { pipeline: 'motion_tracks', motion_tracks: { adapter_strength: 1, guide_strength: 1 } } } };

/** Masked source editing has its own eight-plus-two workflow and canvas offsets. */
export const Inpainting: Story = { args: { engine: { ...meta.args.engine, inpainting: true, pipelines: ['distilled_two_stage', 'inpaint'], pipeline_modes: { distilled_two_stage: ['t2va', 'fl2va'], inpaint: ['ref2va'] } }, value: { pipeline: 'inpaint', inpainting: { left: 64, top: 64 } }, size: '640x512' }, render: (args) => {
  const [value, setValue] = useState<WorkflowDraft>(args.value);
  const [size, setSize] = useState<string | null>(args.size);
  return <LtxControls {...args} value={value} size={size} onSize={setSize} onChange={setValue} />;
} };

/** A retake whose library holds no clip yet offers to add one. */
export const RetakeEmptyLibrary: Story = { args: { mode: 'ref2va', assets: [], value: { pipeline: 'retake', editing: { operation: 'retake', start_seconds: 0, end_seconds: 1 } } } };
/** A retake source the library has read: its facts are said beside it. */
export const RetakeKnownClip: Story = {
  args: {
    mode: 'ref2va',
    assets: [{ sha256: 'a'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 2048, label: 'Street source', added_at: 1, width: 512, height: 512, fps: 24, frame_count: 121, seconds: 5.042 }],
    references: [{ role: 'source', sha256: 'a'.repeat(64), label: 'Street source', kind: 'video' }],
    size: '512x512',
    value: { pipeline: 'retake', editing: { operation: 'retake', start_seconds: 0, end_seconds: 1 } },
  },
};
