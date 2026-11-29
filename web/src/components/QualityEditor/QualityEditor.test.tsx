import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { QualityEditor } from './QualityEditor';
import type { EngineSettingsProps, EngineTierProps, QualityEditorProps } from './QualityEditor.types';

const tier = (over: Partial<EngineTierProps> = {}): EngineTierProps => ({
  steps: 4,
  onSteps: vi.fn(),
  adapter: 'turbo_4step',
  distilledSteps: 4,
  adapters: [
    { name: 'turbo_4step', meta: '4 steps' },
    { name: 'turbo_8step', meta: '8 steps' },
  ],
  fullSchedule: 'full schedule · 20 steps',
  onAdapter: vi.fn(),
  strength: null,
  cardStrength: 1,
  onStrength: vi.fn(),
  canvas: 'trained',
  canvasSize: { width: 1344, height: 768 },
  draftAvailable: true,
  onCanvas: vi.fn(),
  onCustomSize: vi.fn(() => null),
  was: {},
  onResetField: vi.fn(),
  estimate: '~5 min',
  presetEstimate: '~5 min',
  ...over,
});

const settings = (over: Partial<EngineSettingsProps> = {}): EngineSettingsProps => ({
  sampler: 'res_multistep',
  samplers: ['res_multistep', 'euler', 'heun'],
  onSampler: vi.fn(),
  scheduler: 'simple',
  schedulers: ['simple', 'beta', 'karras'],
  onScheduler: vi.fn(),
  videoShift: null,
  audioShift: null,
  videoShiftDefault: '6 · adapter',
  audioShiftDefault: '3 · card',
  shiftBounds: [0.01, 100],
  onVideoShift: vi.fn(),
  onAudioShift: vi.fn(),
  ...over,
});

const props = (over: Partial<QualityEditorProps> = {}): QualityEditorProps => ({
  presets: [
    { name: 'draft', title: 'Draft' },
    { name: 'standard', title: 'Standard' },
    { name: 'best', title: 'Best' },
  ],
  preset: 'draft',
  onPreset: vi.fn(),
  onReset: vi.fn(),
  summary: '4 steps · turbo_4step · 1344×768',
  engine: tier(),
  ...over,
});

describe('QualityEditor', () => {
  it('keeps the tier folded until asked, and unfolds it pre-filled from the preset', async () => {
    const user = userEvent.setup();
    renderWithTheme(<QualityEditor {...props()} />);
    expect(within(screen.getByRole('group', { name: 'Quality' })).getByRole('radio', { name: 'Draft' })).toBeChecked();
    expect(screen.getByText('4 steps · turbo_4step · 1344×768')).toBeInTheDocument();
    const disclosure = screen.getByRole('button', { name: /engine/ });
    expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Steps')).toBeNull();
    await user.click(disclosure);
    expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Steps')).toHaveValue('4');
    // Nothing departed, so there is nothing to reset to.
    expect(screen.getByRole('button', { name: 'Reset to preset' })).toBeDisabled();
    expect(screen.getByLabelText('Estimate')).toHaveTextContent('~5 min');
  });

  it('opens on its changes, shows what each was, and resets them one at a time or all', async () => {
    const user = userEvent.setup();
    const onResetField = vi.fn();
    const onReset = vi.fn();
    const onPreset = vi.fn();
    renderWithTheme(<QualityEditor {...props({ onReset, onPreset, engine: tier({ steps: 6, onResetField, was: { steps: '4', canvas: 'trained' }, canvas: 'draft', canvasSize: { width: 864, height: 480 }, estimate: '~6 min' }) })} />);
    expect(screen.getByRole('button', { name: /engine · 2 changes/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('was 4')).toBeInTheDocument();
    expect(screen.getByText('was trained')).toBeInTheDocument();
    expect(screen.getByText(/864×480 · 0.41 MP/)).toBeInTheDocument();
    // The cost of the change is read where it is made.
    expect(screen.getByLabelText('Estimate')).toHaveTextContent('~6 min · was ~5 min');
    await user.click(screen.getByRole('button', { name: 'Reset steps to the preset' }));
    expect(onResetField).toHaveBeenCalledWith('steps');
    await user.click(screen.getByRole('button', { name: 'Reset to preset' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    // The departed preset stays selected, and choosing it again goes back to it.
    await user.click(within(screen.getByRole('group', { name: 'Quality' })).getByRole('radio', { name: 'Draft' }));
    expect(onPreset).toHaveBeenCalledWith('draft');
  });

  it('commits a number as it is typed, but only once the text reads back the same', async () => {
    const user = userEvent.setup();
    const onSteps = vi.fn();
    const onStrength = vi.fn();
    renderWithTheme(<QualityEditor {...props({ defaultOpen: true, engine: tier({ onSteps, onStrength }) })} />);
    const steps = screen.getByLabelText('Steps');
    await user.clear(steps);
    await user.type(steps, '12');
    expect(onSteps).toHaveBeenLastCalledWith(12);
    // Out of range is not a step count: the field returns to the committed one.
    await user.clear(steps);
    await user.type(steps, '400');
    await user.tab();
    expect(steps).toHaveValue('4');
    const strength = screen.getByLabelText('Adapter strength');
    expect(strength).toHaveAttribute('placeholder', '1');
    await user.type(strength, '0.');
    // `0` is a strength and lands; `0.` would read back as 0 and rewrite the
    // field under the caret, so it waits for the next digit.
    expect(onStrength).toHaveBeenCalledTimes(1);
    expect(onStrength).toHaveBeenLastCalledWith(0);
    expect(strength).toHaveValue('0.');
    await user.type(strength, '8');
    expect(onStrength).toHaveBeenLastCalledWith(0.8);
  });

  it('clears a strength back to the card default', async () => {
    const user = userEvent.setup();
    const onStrength = vi.fn();
    renderWithTheme(<QualityEditor {...props({ defaultOpen: true, engine: tier({ strength: 0.7, onStrength, was: { strength: '1' } }) })} />);
    await user.clear(screen.getByLabelText('Adapter strength'));
    await user.tab();
    expect(onStrength).toHaveBeenLastCalledWith(null);
  });

  it('chooses an adapter, or none for the full schedule', async () => {
    const user = userEvent.setup();
    const onAdapter = vi.fn();
    renderWithTheme(<QualityEditor {...props({ defaultOpen: true, engine: tier({ onAdapter }) })} />);
    await user.click(screen.getByRole('button', { name: 'Adapter' }));
    await user.click(screen.getByRole('button', { name: /turbo_8step/ }));
    expect(onAdapter).toHaveBeenLastCalledWith('turbo_8step');
    await user.click(screen.getByRole('button', { name: 'Adapter' }));
    await user.click(screen.getByRole('button', { name: /^none/ }));
    expect(onAdapter).toHaveBeenLastCalledWith(null);
  });

  it('says why a step count off the adapter’s distillation is a risk', () => {
    const { rerender } = renderWithTheme(<QualityEditor {...props({ defaultOpen: true })} />);
    expect(screen.getByText('The count the adapter was distilled for.')).toBeInTheDocument();
    rerender(<QualityEditor {...props({ defaultOpen: true, engine: tier({ steps: 6, was: { steps: '4' } }) })} />);
    expect(screen.getByText(/distilled for 4 steps; other counts land its hops in the wrong places/)).toBeInTheDocument();
  });

  it('says there is no strength without an adapter', () => {
    renderWithTheme(<QualityEditor {...props({ preset: 'best', defaultOpen: true, engine: tier({ adapter: null, distilledSteps: null, steps: 20 }) })} />);
    expect(screen.getByText('no adapter')).toBeInTheDocument();
    expect(screen.queryByLabelText('Adapter strength')).toBeNull();
  });

  it('picks the canvas, and says why an exact size cannot be used', async () => {
    const user = userEvent.setup();
    const onCanvas = vi.fn();
    const onCustomSize = vi.fn(() => "over the card's 1.03 MP budget");
    const { rerender } = renderWithTheme(<QualityEditor {...props({ defaultOpen: true, engine: tier({ onCanvas }) })} />);
    await user.click(within(screen.getByRole('group', { name: 'Canvas' })).getByRole('radio', { name: 'Draft' }));
    expect(onCanvas).toHaveBeenLastCalledWith('draft');
    rerender(<QualityEditor {...props({ defaultOpen: true, engine: tier({ onCanvas, onCustomSize, canvas: 'custom', was: { canvas: 'trained' } }) })} />);
    const width = screen.getByLabelText('Canvas width');
    expect(width).toHaveValue('1344');
    await user.clear(width);
    await user.type(width, '2048{Enter}');
    expect(onCustomSize).toHaveBeenLastCalledWith(2048, 768);
    expect(screen.getByRole('alert')).toHaveTextContent("over the card's 1.03 MP budget");
  });

  it('offers no draft on a card with no edge below its trained one', async () => {
    const user = userEvent.setup();
    renderWithTheme(<QualityEditor {...props({ engine: tier({ draftAvailable: false }) })} />);
    await user.click(screen.getByRole('button', { name: /engine/ }));
    const canvas = screen.getByRole('group', { name: 'Canvas' });
    expect(canvas).not.toHaveTextContent('Draft');
  });

  it('is only the presets where the card reports no engine facts', () => {
    renderWithTheme(<QualityEditor {...props({ engine: undefined })} />);
    expect(screen.getByRole('radio', { name: 'Standard' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /engine/ })).toBeNull();
  });

  it('offers the engine’s own samplers and schedules, and a shift that falls back when cleared', async () => {
    const user = userEvent.setup();
    const onSampler = vi.fn();
    const onScheduler = vi.fn();
    const onVideoShift = vi.fn();
    renderWithTheme(<QualityEditor {...props({ defaultOpen: true, engine: tier({ settings: settings({ onSampler, onScheduler, onVideoShift }) }) })} />);
    await user.click(screen.getByRole('button', { name: 'Sampler' }));
    await user.click(screen.getByRole('button', { name: 'heun' }));
    expect(onSampler).toHaveBeenLastCalledWith('heun');
    await user.click(screen.getByRole('button', { name: 'Schedule' }));
    await user.click(screen.getByRole('button', { name: 'karras' }));
    expect(onScheduler).toHaveBeenLastCalledWith('karras');
    // A blank shift says what the render uses and where it comes from.
    expect(screen.getByText('6 · adapter')).toBeInTheDocument();
    expect(screen.getByText('3 · card')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Video shift'), '9');
    expect(onVideoShift).toHaveBeenLastCalledWith(9);
    // A shift outside the engine’s range never commits.
    await user.clear(screen.getByLabelText('Video shift'));
    await user.type(screen.getByLabelText('Video shift'), '500');
    expect(onVideoShift).not.toHaveBeenCalledWith(500);
    // Reference sizing belongs to reference renders alone.
    expect(screen.queryByRole('group', { name: 'Reference sizing' })).toBeNull();
  });

  it('marks a changed setting with what the preset had, and sizes references on a reference render', async () => {
    const user = userEvent.setup();
    const onResetField = vi.fn();
    const onReferenceSizing = vi.fn();
    renderWithTheme(
      <QualityEditor
        {...props({
          defaultOpen: true,
          engine: tier({
            was: { sampler: 'res_multistep' },
            onResetField,
            settings: settings({ sampler: 'heun', referenceSizing: 'match', onReferenceSizing }),
          }),
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Reset sampler to the preset' }));
    expect(onResetField).toHaveBeenCalledWith('sampler');
    const sizing = screen.getByRole('group', { name: 'Reference sizing' });
    await user.click(within(sizing).getByRole('radio', { name: 'Max' }));
    expect(onReferenceSizing).toHaveBeenCalledWith('max');
  });
});
