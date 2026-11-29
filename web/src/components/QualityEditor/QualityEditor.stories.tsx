import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import styled from 'styled-components';
import type { ReadinessReport } from '../../api';
import { qualityModel, type QualityShot } from '../../screens/Compose/quality';
import { Stage } from '../../stories/helpers';
import { QualityEditor } from './QualityEditor';
import type { EngineTierProps } from './QualityEditor.types';

const tier: EngineTierProps = {
  steps: 4,
  onSteps: () => undefined,
  adapter: 'turbo_fl2v_4step_768p',
  distilledSteps: 4,
  adapters: [
    { name: 'turbo_fl2v_4step_768p', meta: '4 steps' },
    { name: 'turbo_fl2v_8step_768p', meta: '8 steps' },
  ],
  fullSchedule: 'full schedule · 20 steps',
  onAdapter: () => undefined,
  strength: null,
  cardStrength: 1,
  onStrength: () => undefined,
  canvas: 'trained',
  canvasSize: { width: 1344, height: 768 },
  draftAvailable: true,
  onCanvas: () => undefined,
  onCustomSize: () => null,
  was: {},
  onResetField: () => undefined,
  estimate: '~5 min',
  presetEstimate: '~5 min',
};

const meta = {
  title: 'Forms/QualityEditor',
  component: QualityEditor,
  args: {
    presets: [
      { name: 'draft', title: 'Draft' },
      { name: 'standard', title: 'Standard' },
      { name: 'best', title: 'Best' },
    ],
    preset: 'draft',
    onPreset: () => undefined,
    onReset: () => undefined,
    summary: '4 steps · turbo_fl2v_4step_768p · 1344×768',
    engine: tier,
  },
  decorators: [(Story) => <Stage $width="420px">{Story()}</Stage>],
} satisfies Meta<typeof QualityEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The preset alone, the engine tier folded behind its disclosure. */
export const Folded: Story = {};

/** Unfolded on the preset: every field pre-filled, nothing to reset. */
export const Unfolded: Story = { args: { defaultOpen: true } };

/** Two changes against Standard: each says what it was, and the cost says what it moved from. */
export const WithChanges: Story = {
  args: {
    preset: 'standard',
    summary: '6 steps · turbo_fl2v_8step_768p · 864×480',
    engine: { ...tier, steps: 6, adapter: 'turbo_fl2v_8step_768p', distilledSteps: 8, canvas: 'draft', canvasSize: { width: 864, height: 480 }, was: { steps: '8', canvas: 'trained' }, estimate: '~5 min', presetEstimate: '~7 min' },
  },
};

/** Best: no adapter, so no strength to set. */
export const FullSchedule: Story = {
  args: { preset: 'best', defaultOpen: true, summary: '20 steps · no adapter · 1344×768', engine: { ...tier, steps: 20, adapter: null, distilledSteps: null, estimate: '~12 min', presetEstimate: '~12 min' } },
};

/** An exact canvas, typed as two edges. */
export const CustomCanvas: Story = {
  args: { defaultOpen: true, engine: { ...tier, canvas: 'custom', canvasSize: { width: 1024, height: 576 }, was: { canvas: 'trained' }, estimate: '~4 min' } },
};

/** A card that reports no engine facts offers the presets and nothing more. */
export const PresetsOnly: Story = { args: { engine: undefined } };

const STORY_SAMPLERS = [
  'res_multistep',
  'res_multistep_ancestral',
  'euler',
  'euler_ancestral',
  'heun',
  'heunpp2',
  'exp_heun_2_x0',
  'exp_heun_2_x0_sde',
  'dpm_2',
  'dpm_2_ancestral',
  'lms',
  'dpmpp_2s_ancestral',
  'dpmpp_sde',
  'dpmpp_sde_gpu',
  'dpmpp_2m',
  'dpmpp_2m_sde',
  'dpmpp_2m_sde_gpu',
  'dpmpp_2m_sde_heun',
  'dpmpp_2m_sde_heun_gpu',
  'dpmpp_3m_sde',
  'dpmpp_3m_sde_gpu',
  'ddpm',
  'lcm',
  'ipndm',
  'ipndm_v',
  'deis',
  'gradient_estimation',
  'er_sde',
  'seeds_2',
  'seeds_3',
  'sa_solver',
  'sa_solver_pece',
  'ddim',
  'uni_pc',
  'uni_pc_bh2',
];

/** Evaluations per step and saved on the last steps, as the child publishes them. */
const storyPasses = (name: string): [number, number] => {
  if (name === 'seeds_3') {
    return [3, 2];
  }
  if (name === 'heunpp2') {
    return [3, 3];
  }
  const second = ['heun', 'exp_heun_2_x0', 'exp_heun_2_x0_sde', 'dpm_2', 'dpm_2_ancestral', 'dpmpp_2s_ancestral', 'dpmpp_sde', 'dpmpp_sde_gpu', 'seeds_2', 'sa_solver_pece'];
  return second.includes(name) ? [2, 1] : [1, 0];
};

const report: ReadinessReport = {
  ready: true,
  api_reachable: true,
  default_model: 'minimax/h3-fl2va',
  qualities: [
    { model: 'minimax/h3-fl2va', name: 'draft', title: 'Turbo 4', adapter: 'turbo_fl2v_4step_768p', steps: 4, note: '4 steps · turbo', estimated_seconds: 258 },
    { model: 'minimax/h3-fl2va', name: 'standard', title: 'Turbo 8', adapter: 'turbo_fl2v_8step_768p', steps: 8, note: '8 steps · turbo', estimated_seconds: 506 },
    { model: 'minimax/h3-fl2va', name: 'best', title: 'Full 20', adapter: null, steps: 20, note: '20 steps · no adapter', estimated_seconds: 1250 },
  ],
  engines: [
    {
      model: 'minimax/h3-fl2va',
      default_steps: 20,
      canvas_multiple: 32,
      trained_short_edge: 768,
      draft_short_edge: 480,
      max_pixels: 1032192,
      adapters: [
        { name: 'turbo_fl2v_4step_768p', steps: 4, strength: 1, modes: ['t2va', 'fl2va'], video_shift: 6, audio_shift: 3 },
        { name: 'turbo_fl2v_8step_768p', steps: 8, strength: 1, modes: ['t2va', 'fl2va'], video_shift: 12, audio_shift: 3 },
      ],
      default_seconds: 4,
      fps: 24,
      frame_grid_multiple: 17,
      frame_grid_offset: 5,
      // What the host holding the card learned from three of its own renders.
      speed: {
        host: 'kite6',
        renders: 3,
        points: [
          { volume: 864 * 480 * 107, seconds_per_pass: 16, renders: 2 },
          { volume: 1344 * 768 * 107, seconds_per_pass: 62, renders: 1 },
        ],
        start_seconds: 0,
        tail_seconds: 10,
        grow_exponent: 1.5,
        shrink_exponent: 1,
      },
      // The engine's own lists, as the models route publishes them.
      samplers: STORY_SAMPLERS,
      sampler_passes: STORY_SAMPLERS.map(storyPasses),
      default_sampler: 'res_multistep',
      schedulers: ['simple', 'normal', 'sgm_uniform', 'beta', 'kl_optimal', 'linear_quadratic', 'karras', 'exponential', 'ddim_uniform'],
      default_scheduler: 'simple',
      video_shift: 12,
      audio_shift: 3,
      shift_bounds: [0.01, 100],
    },
  ],
};

const SlateLine = styled.p`
  margin: 0 0 ${({ theme }) => theme.space[5]};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.value};
  color: ${({ theme }) => theme.color.text.muted};
`;

/** The real quality model over a shot held in the story: every edit moves the deltas and the cost. */
const Live = () => {
  const [shot, setShot] = useState<Omit<QualityShot, 'applyQuality' | 'setEngine'>>({
    quality: null,
    lora: null,
    steps: null,
    loraStrength: null,
    size: null,
    canvas: null,
    aspect: '16:9',
    mode: 'auto',
    references: [],
    model: null,
    sampler: null,
    scheduler: null,
    videoShift: null,
    audioShift: null,
    referenceFidelity: null,
    seconds: null,
  });
  const model = qualityModel(
    {
      ...shot,
      applyQuality: (option) => {
        setShot((current) => ({ ...current, quality: option.name, lora: option.adapter ?? null, steps: option.steps, loraStrength: null, canvas: null, size: null }));
      },
      setEngine: (patch) => {
        setShot((current) => ({ ...current, ...patch }));
      },
    },
    report,
    null,
    'card default',
  );
  return model.editor === null ? null : (
    <div>
      <SlateLine>slate · quality · {model.word}</SlateLine>
      <QualityEditor {...model.editor} />
    </div>
  );
};

export const Interactive: Story = { render: () => <Live /> };
