import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { LtxControls } from './LtxControls';
import type { LtxControlsProps } from './LtxControls.types';

const props = (): LtxControlsProps => ({
  engine: { model: 'ltx', family: 'ltx-2.5', transformer_variant: 'distilled', default_steps: 8, sampling_stage_steps: [8, 3], canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, default_seconds: 1, fps: 24,
    pipelines: ['distilled_two_stage', 'retake'], pipeline_modes: { distilled_two_stage: ['t2va', 'fl2va', 'ref2va'], retake: ['ref2va'] }, decoders: ['convolutional'], decoder_modes: { convolutional: ['t2va', 'fl2va', 'ref2va'] }, audio_conditioning: true, prompt_relay: true, generated_keyframes: true },
  value: {}, mode: 't2va', steps: null, size: null, assets: [], references: [], onChange: vi.fn(), onSteps: vi.fn(), onSize: vi.fn(), onSource: vi.fn(),
});

describe('LtxControls', () => {
  it('offers inpainting in reference mode and excludes incompatible generation controls', async () => {
    const user = userEvent.setup(); const p = props();
    const engine = { ...p.engine, inpainting: true, pipelines: ['distilled_two_stage' as const, 'inpaint' as const], pipeline_modes: { distilled_two_stage: ['t2va' as const], inpaint: ['ref2va' as const] } };
    const view = renderWithTheme(<LtxControls {...p} engine={engine} />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'LTX workflow' }), 'inpaint');
    expect(p.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ pipeline: 'inpaint', inpainting: { left: 0, top: 0 }, duration: 'fixed', decoder: 'convolutional', editing: null, prompt_relay: null }));
    view.rerender(<LtxControls {...p} engine={engine} value={{ pipeline: 'inpaint', inpainting: {} }} />);
    expect(screen.getByRole('option', { name: 'Distilled · two stages' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Inpainting source clip' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'LTX source audio' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add scene prompts' })).not.toBeInTheDocument();
    expect(screen.queryByText(/This card uses a fixed schedule/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'LTX workflow' }), 'distilled_two_stage');
    expect(p.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ pipeline: 'distilled_two_stage', inpainting: null }));
  });
  it('uses published HQ defaults and clears old guidance when switching workflows', async () => {
    const user = userEvent.setup(); const p = props();
    renderWithTheme(<LtxControls {...p} engine={{ ...p.engine, transformer_variant: 'dev', default_steps: 30, pipelines: ['dev_two_stage', 'hq_two_stage'], pipeline_modes: { dev_two_stage: ['t2va'], hq_two_stage: ['t2va'] }, guidance: { video_cfg: 3, audio_cfg: 7, stg_scale: 0, modality_scale: 1 }, pipeline_defaults: { hq_two_stage: { base_steps: 15, sampler: 'res2s', sampling_stage_steps: [15, 3], guidance: { video_cfg: 3, audio_cfg: 7, stg_scale: 0, modality_scale: 3 } } } }} value={{ pipeline: 'hq_two_stage' }} />);
    expect(screen.getByRole('textbox', { name: 'LTX base steps' })).toHaveAttribute('placeholder', '15');
    expect(screen.getByRole('textbox', { name: 'Sound sync' })).toHaveAttribute('placeholder', '3');
    await user.selectOptions(screen.getByRole('combobox', { name: 'LTX workflow' }), 'dev_two_stage');
    expect(p.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ pipeline: 'dev_two_stage', guidance: null }));
  });

  it('offers only published workflows and decoders with no H3 settings', () => {
    renderWithTheme(<LtxControls {...props()} />);
    expect(screen.getByRole('option', { name: 'Retake a region' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Diffusion' })).not.toBeInTheDocument();
    expect(screen.queryByText(/sigma shift|res_multistep/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'LTX base steps' })).not.toBeInTheDocument();
    // The schedule is the card's own, in steps, not a fixed sentence.
    expect(screen.getByText(/fixed schedule: 8 steps, then 3 refining steps\./)).toBeInTheDocument();
  });
  it('sets editing controls together when the workflow changes', async () => {
    const user = userEvent.setup(); const p = props();
    renderWithTheme(<LtxControls {...p} />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'LTX workflow' }), 'retake');
    expect(p.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ pipeline: 'retake', editing: { operation: 'retake', start_seconds: 0, end_seconds: 1 }, duration: 'fixed', prompt_relay: null, guidance: null }));
  });
  it('selects uploaded audio explicitly and keeps source workflows fixed', async () => {
    const user = userEvent.setup(); const p = props();
    const asset = { sha256: 'a'.repeat(64), kind: 'audio' as const, media_type: 'audio/wav', size_bytes: 10, added_at: 1, label: 'rain.wav' };
    renderWithTheme(<LtxControls {...p} assets={[asset]} />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'LTX source audio' }), asset.sha256);
    expect(p.onSource).toHaveBeenCalledWith('reference', asset);
    expect(p.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ audio_conditioning: { start_seconds: 0 }, duration: 'fixed', prompt_relay: null }));
  });
  it('creates at least two ordered scene prompts', async () => {
    const user = userEvent.setup(); const p = props(); renderWithTheme(<LtxControls {...p} />);
    await user.click(screen.getByRole('button', { name: 'Add scene prompts' }));
    expect(p.onChange).toHaveBeenCalledWith({ prompt_relay: { segments: [{ prompt: '', length: 1 }, { prompt: '', length: 1 }] } });
  });
  it('does not offer source-unsafe automatic duration or scene prompts during editing', () => {
    const p = props(); renderWithTheme(<LtxControls {...p} engine={{ ...p.engine, automatic_duration: true, automatic_duration_modes: ['ref2va'] }} value={{ pipeline: 'retake', editing: { operation: 'retake', start_seconds: 0, end_seconds: 1 } }} />);
    expect(screen.queryByRole('combobox', { name: 'LTX duration' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add scene prompts' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'LTX source video' })).toBeInTheDocument();
  });
  it('offers explicit temporal refinement only with selected DFR assets', async () => {
    const user = userEvent.setup(); const p = props();
    renderWithTheme(<LtxControls {...p} engine={{ ...p.engine, pipelines: ['dfr'], pipeline_modes: { dfr: ['t2va'] }, temporal_upscaling: true, temporal_upscaling_modes: ['t2va', 'fl2va'] }} value={{ pipeline: 'dfr' }} />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'DFR motion detail' }), '1');
    expect(p.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ temporal_upscalings: 1 }));
    expect(screen.getByRole('textbox', { name: 'Generated keyframe interval' })).toHaveAttribute('placeholder', '24');
  });
  it('does not offer a temporal pass without its upscaler', () => {
    const p = props();
    renderWithTheme(<LtxControls {...p} engine={{ ...p.engine, pipelines: ['dfr'], pipeline_modes: { dfr: ['t2va'] } }} value={{ pipeline: 'dfr' }} />);
    expect(screen.queryByRole('option', { name: /Double frame rate/ })).not.toBeInTheDocument();
  });

});

it('enables Union as its own fixed workflow and clears it before source editing', async () => {
  const user = userEvent.setup(); const p = props();
  const asset = { sha256: 'a'.repeat(64), kind: 'video' as const, media_type: 'video/mp4', size_bytes: 10, label: 'Guide', added_at: 1 };
  const engine = { ...p.engine, union_control: true, union_guides: [{ kind: 'edges' as const, modes: ['t2va' as const] }] };
  const rendered = renderWithTheme(<LtxControls {...p} engine={engine} assets={[asset]} value={{ duration: 'auto', prompt_relay: { segments: [{ prompt: 'first', length: 1 }, { prompt: 'second', length: 1 }] } }} />);
  await user.selectOptions(screen.getByRole('combobox', { name: 'Union guide clip' }), asset.sha256);
  expect(p.onSource).toHaveBeenCalledWith('control', asset);
  const activated = vi.mocked(p.onChange).mock.calls.at(-1)?.[0];
  expect(activated).toMatchObject({ pipeline: 'distilled_two_stage', duration: 'fixed', prompt_relay: null, audio_conditioning: null, editing: null });
  expect(activated?.union_control).toMatchObject({ guide: 'edges' });
  rendered.rerender(<LtxControls {...p} engine={engine} value={{ pipeline: 'distilled_two_stage', union_control: { guide: 'edges' } }} />);
  expect(screen.queryByRole('combobox', { name: 'LTX source audio' })).not.toBeInTheDocument();
  await user.selectOptions(screen.getByRole('combobox', { name: 'LTX workflow' }), 'retake');
  expect(p.onSource).toHaveBeenLastCalledWith('control', null);
  const edited = vi.mocked(p.onChange).mock.calls.at(-1)?.[0];
  expect(edited?.union_control).toBeNull();
  expect(edited?.editing).toMatchObject({ operation: 'retake' });
});

it.each([
  { pipeline: 'motion_tracks' as const },
  { pipeline: 'motion_tracks' as const, motion_tracks: { adapter_strength: 1, guide_strength: 1 } },
  { motion_tracks: { adapter_strength: 1, guide_strength: 1 } },
])('keeps source audio unavailable for an active Motion shot: %j', (value) => {
  const p = props();
  const audio = { sha256: 'a'.repeat(64), kind: 'audio' as const, media_type: 'audio/wav', size_bytes: 10, added_at: 1, label: 'rain.wav' };
  renderWithTheme(<LtxControls {...p} engine={{ ...p.engine, motion_tracks: true, pipelines: ['motion_tracks'], pipeline_modes: { motion_tracks: ['fl2va'] } }} mode="fl2va" value={value} assets={[audio]} />);
  expect(screen.getByRole('group', { name: 'Motion paths' })).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'LTX source audio' })).not.toBeInTheDocument();
  expect(p.onSource).not.toHaveBeenCalled();
  expect(p.onChange).not.toHaveBeenCalled();
});

describe('LtxControls words', () => {
  it('says what a refused number accepts, and when a retake ends before it starts', async () => {
    const user = userEvent.setup();
    const p = props();
    renderWithTheme(<LtxControls {...p} value={{ pipeline: 'retake', editing: { operation: 'retake', start_seconds: 2, end_seconds: 1 } }} />);
    expect(screen.getByText('The retake must end after it starts.')).toBeInTheDocument();
    const start = screen.getByRole('textbox', { name: 'Retake start' });
    await user.clear(start);
    await user.type(start, '500');
    await user.tab();
    expect(screen.getByText('Use 0 to 120 s; the field kept its last value.')).toBeInTheDocument();
    expect(start).toHaveValue('2');
  });
});

describe('LtxControls frame size', () => {
  it('reads a frame size written the way the plan readout writes it', () => {
    const p = props();
    renderWithTheme(<LtxControls {...p} />);
    const field = screen.getByRole('textbox', { name: 'LTX frame size' });
    for (const written of ['640×384', '640 x 384', '640X384']) {
      fireEvent.change(field, { target: { value: written } });
      expect(p.onSize).toHaveBeenLastCalledWith('640x384');
    }
  });
});
