import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setClient } from '../../api/instance';
import type { CardEngine, RenderPlan, StudioClient } from '../../api';
import { useAssetsStore, useComposerStore, useNoticesStore, useReadinessStore, useRefinerStore, useRenderStore, useSessionStore } from '../../state';
import { renderWithTheme } from '../../test/render';
import { Compose } from './Compose';

const plan: RenderPlan = { plan_digest: 'p'.repeat(64), model: 'minimax/h3', display_name: 'MiniMax H3', mode: 't2va', seconds: 4, frames: 107, fps: 24, width: 1344, height: 768, steps: 4, adapter: null, seed: 7, audio: true, render_host: 'kite6', lane: 'comfy-cuda', estimated_seconds: 300, license_notice: 'Open-weight use is territorially scoped by the MiniMax license.' };

const empty = { operations: [], next_offset: null, active: 0, outstanding: 0 };

describe('Compose', () => {
  const client = {
    plan: vi.fn(),
    render: { start: vi.fn(), list: vi.fn().mockResolvedValue(empty), status: vi.fn(), cancel: vi.fn() },
    refine: { start: vi.fn(), status: vi.fn(), cancel: vi.fn(), list: vi.fn().mockResolvedValue(empty) },
    assets: { list: vi.fn().mockResolvedValue({ count: 0, assets: [] }), upload: vi.fn() },
    readiness: vi.fn().mockResolvedValue({ ready: true, api_reachable: true, clip_seconds: [4, 15] }),
    media: { asset: (sha: string) => new URL(`http://127.0.0.1:1/s/t/media/assets/${sha}`), render: (path: string) => new URL(`http://127.0.0.1:1/s/t/media/renders/${path.split('/').pop() ?? ''}`), refinement: vi.fn() },
  };
  beforeEach(() => {
    useComposerStore.getState().reset();
    useRefinerStore.getState().dismiss();
    useNoticesStore.setState({ notices: [] });
    useRenderStore.setState({ rows: [], polling: false, listedAt: null });
    useAssetsStore.setState({ assets: [{ sha256: 'a'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 1, added_at: 1, label: 'dawn.png' }], count: 1 });
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, clip_seconds: [4, 15] } });
    useSessionStore.setState({ view: 'compose' });
    client.plan.mockReset();
    client.render.start.mockReset();
    client.refine.start.mockReset();
    client.refine.status.mockReset();
    setClient(client as unknown as StudioClient);
  });
  afterEach(() => {
    useRenderStore.getState().stopPolling();
    setClient(null);
  });

  it('names each card by what it adds, says where it is ready, and offers LTX only its own inputs', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    const ltx = (model: string, extra: Partial<CardEngine> = {}): CardEngine => ({ model, family: 'ltx-2.5', display_name: 'LTX-2.5', default_steps: 8, default_seconds: 5, fps: 24, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, audio_conditioning: true, pipelines: ['distilled_two_stage'], ...extra });
    useReadinessStore.setState({ report: {
      ready: true,
      api_reachable: true,
      default_model: 'Lightricks/LTX-2.5-distilled-comfy-int8',
      default_host: 'kite6',
      video_models: ['Lightricks/LTX-2.5-distilled-inpaint-comfy-int8', 'Lightricks/LTX-2.5-distilled-comfy-int8'],
      engines: [ltx('Lightricks/LTX-2.5-distilled-comfy-int8'), ltx('Lightricks/LTX-2.5-distilled-inpaint-comfy-int8', { pipelines: ['distilled_two_stage', 'inpaint'] })],
      lanes: [{ node: 'kite6', backends: ['comfy-cuda'], placed_models: ['Lightricks/LTX-2.5-distilled-comfy-int8'] }],
    } });
    renderWithTheme(<Compose />);
    const picker = screen.getByRole('button', { name: 'Video model: LTX-2.5 · Distilled' });
    expect(screen.getByText(/Other LTX-2\.5 cards add inpaint and expand/)).toBeInTheDocument();
    await user.click(picker);
    const options = within(screen.getByRole('group', { name: 'Choices' })).getAllByRole('button').map((option) => option.textContent);
    // Ready cards come first, each named by what it adds, with where it is ready.
    expect(options[0]).toMatch(/LTX-2\.5 · Distilled.*ready on kite6/);
    expect(options[1]).toMatch(/LTX-2\.5 · Inpaint and expand.*not placed/);
    await user.keyboard('{Escape}');
    // Escape closes the menu.
    expect(screen.queryByRole('group', { name: 'Choices' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '+ reference' }));
    const roles = within(screen.getByRole('group', { name: 'Role' }));
    for (const name of ['start frame', 'end frame', 'keyframe', 'source audio']) expect(roles.getByRole('radio', { name })).toBeInTheDocument();
    expect(roles.queryByRole('radio', { name: 'follow' })).toBeNull();
    expect(roles.queryByRole('radio', { name: 'reference' })).toBeNull();
    expect(roles.getByRole('radio', { name: 'start frame' })).toBeChecked();
  });

  it('treats an LTX card the report does not describe as LTX while its facts load', async () => {
    const user = userEvent.setup();
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'minimax/h3', video_models: ['minimax/h3', 'Lightricks/LTX-2.5-distilled-union-comfy-int8'], engines: [], lanes: [] } });
    useComposerStore.setState({ model: 'Lightricks/LTX-2.5-distilled-union-comfy-int8' });
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: '+ reference' }));
    const roles = within(screen.getByRole('group', { name: 'Role' }));
    // H3's style reference and followed clip are not offered on an LTX card.
    expect(roles.queryByRole('radio', { name: 'reference' })).toBeNull();
    expect(roles.queryByRole('radio', { name: 'follow' })).toBeNull();
    expect(roles.getByRole('radio', { name: 'start frame' })).toBeChecked();
  });

  it('closes the Mode editor when a source workflow takes the mode over', async () => {
    const user = userEvent.setup();
    const ltx: CardEngine = { model: 'ltx', family: 'ltx-2.5', display_name: 'LTX-2.5', default_steps: 8, default_seconds: 5, fps: 24, canvas_multiple: 64, trained_short_edge: 512, draft_short_edge: 448, audio_conditioning: true, pipelines: ['distilled_two_stage'] };
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'ltx', video_models: ['ltx'], engines: [ltx], lanes: [] } });
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: /^mode(?!l)/i }));
    expect(screen.getByRole('group', { name: 'Mode' })).toBeInTheDocument();
    act(() => {
      useComposerStore.getState().setWorkflow({ audio_conditioning: { start_seconds: 0 }, pipeline: 'distilled_two_stage' });
    });
    expect(screen.queryByRole('group', { name: 'Mode' })).toBeNull();
  });

  it('keeps a plan refusal under Plan until the next edit', async () => {
    const user = userEvent.setup();
    client.plan.mockRejectedValueOnce(new Error('Frames mode needs a start frame'));
    renderWithTheme(<Compose />);
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'A red fox');
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Frames mode needs a start frame');
    expect(useNoticesStore.getState().notices).toHaveLength(0);
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), '.');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('writes, plans, and renders the reviewed plan', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    client.plan.mockResolvedValue(plan);
    client.render.start.mockResolvedValue({ operation_id: 'r1', state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    renderWithTheme(<Compose />);
    expect(screen.getByRole('button', { name: 'Render' })).toBeDisabled();
    expect(screen.getByText('write something to render')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'A red fox');
    expect(screen.getByText('plan to render')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByTestId('plan')).toHaveTextContent('MiniMax H3');
    expect(screen.getByText('est. 5 min on kite6')).toBeInTheDocument();
    expect(screen.getByText(/territorially scoped/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Render/ })).toBeEnabled();
    // Control Enter renders as Command Enter does.
    await user.click(screen.getByRole('textbox', { name: 'Prompt' }));
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => {
      expect(client.render.start).toHaveBeenCalledTimes(1);
    });
    const sent = client.render.start.mock.calls[0]?.[0] as { prompt: string; plan_digest?: string; seed?: number };
    expect(sent.prompt).toBe('A red fox');
    expect(sent.plan_digest).toBe(plan.plan_digest);
    expect(sent.seed).toBe(7);
    expect(await screen.findByText('take · seed 7')).toBeInTheDocument();
    expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('render queued');
  });

  it('edits the declared LTX workflow and submits it without H3 refinement', async () => {
    const user = userEvent.setup();
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'ltx', video_models: ['ltx'], engines: [{ model: 'ltx', family: 'ltx-2.5', display_name: 'LTX-2.5', transformer_variant: 'distilled', default_steps: 8, trained_short_edge: 512, draft_short_edge: 448, canvas_multiple: 64, default_seconds: 1, fps: 24, frame_grid_multiple: 8, frame_grid_offset: 1, pipelines: ['distilled_two_stage'], pipeline_modes: { distilled_two_stage: ['t2va'] }, decoders: ['convolutional'], decoder_modes: { convolutional: ['t2va'] }, generated_keyframes: true }] } });
    client.plan.mockResolvedValue({ ...plan, family: 'ltx-2.5', model: 'ltx', display_name: 'LTX-2.5', pipeline: 'distilled_two_stage', steps: 8 });
    renderWithTheme(<Compose />);
    expect(screen.queryByRole('button', { name: 'Refine with guides' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^length/ }));
    expect(screen.getByText('s · 25 fr')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('slider', { name: 'Length in seconds' }), { target: { value: '2' } });
    expect(screen.getByText('s · 49 fr')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^length/ }));
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'A fox walks through rain');
    await user.type(screen.getByRole('textbox', { name: 'Generated keyframe interval' }), '16');
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    await waitFor(() => { expect(client.plan).toHaveBeenCalledWith(expect.objectContaining({ generated_keyframe_interval: 16 })); });
    expect(screen.getByTestId('plan')).toHaveTextContent('LTX-2.5');
    expect(client.refine.start).not.toHaveBeenCalled();
  });

  it('attaches a library asset as a reference through the picker and clears the plan', { timeout: 20000 }, async () => {
    const user = userEvent.setup();
    client.plan.mockResolvedValue(plan);
    renderWithTheme(<Compose />);
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'A red fox');
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    await screen.findByTestId('plan');
    await user.click(screen.getByRole('button', { name: '+ reference' }));
    await user.click(screen.getByRole('radio', { name: 'start frame' }));
    await user.click(screen.getByRole('button', { name: 'dawn.png' }));
    expect(useComposerStore.getState().references).toEqual([{ role: 'first_frame', sha256: 'a'.repeat(64), label: 'dawn.png', kind: 'image' }]);
    expect(screen.getByText('start')).toBeInTheDocument();
    expect(screen.queryByTestId('plan')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Remove dawn.png' }));
    expect(useComposerStore.getState().references).toEqual([]);
  });

  it('refuses to refine timed keyframes without a length, then refines and takes the rewrite', async () => {
    const user = userEvent.setup();
    useComposerStore.getState().setPrompt('A red fox');
    useComposerStore.getState().addReference({ role: 'keyframe', sha256: 'a'.repeat(64), label: 'dawn.png', kind: 'image', at: 2 });
    client.refine.start.mockResolvedValue({ operation_id: 'ref1', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    client.refine.status.mockResolvedValue({
      operation_id: 'ref1',
      state: 'succeeded',
      submission: 'accepted',
      submitted_at: 1,
      updated_at: 2,
      stale: false,
      input_digest: 'd',
      result: { prompt: 'integrated_multimodal_description: A red fox trots.\noverall_soundscape: Wind.', prompt_path: 'p', guide: 'base', guide_sha256: 'g', model: 'qwen', mode: 't2va', elapsed_seconds: 3, truncated: false },
    });
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: 'Refine with guides' }));
    expect(useNoticesStore.getState().notices[0]?.title).toBe('set the clip length to refine with timed keyframes');
    expect(client.refine.start).not.toHaveBeenCalled();
    useComposerStore.getState().setSeconds(4);
    await user.click(screen.getByRole('button', { name: 'Refine with guides' }));
    expect(await screen.findByText('integrated_multimodal_description')).toBeInTheDocument();
    expect(client.refine.start.mock.calls[0]?.[0]).toEqual({ prompt: 'A red fox', references: [{ role: 'keyframe', asset_sha256: 'a'.repeat(64), at_seconds: 2 }], seconds: 4 });
    await user.click(screen.getByRole('button', { name: 'Use refined prompt' }));
    expect(useComposerStore.getState().prompt).toContain('overall_soundscape: Wind.');
    expect(screen.queryByText('Refine with guides', { selector: 'span' })).toBeNull();
  });

  it('shows the rail with the finished takes and opens one', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({
      rows: [
        { operation_id: 'r2', state: 'succeeded', submission: 'accepted', submitted_at: 2, updated_at: 3, finished_at: 3, stale: false, input_digest: 'd', input: { prompt: 'Rain on a harbour', seed: 3, plan_digest: 'p'.repeat(64) }, result: { job_id: 'j', video_path: 'renders/r2.mp4', thumbnail_path: 'renders/r2.jpg', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46, total_generation_time: 121 } },
        { operation_id: 'r1', state: 'failed', submission: 'accepted', submitted_at: 1, updated_at: 2, stale: false, input_digest: 'd', input: { prompt: 'Desert road', seed: 9 }, error: 'oom on kite6' },
      ],
      listedAt: 1,
    });
    renderWithTheme(<Compose />);
    expect(screen.getByRole('button', { name: 'all 2' })).toBeInTheDocument();
    expect(screen.getByText('1344×768 · seed 3 · rendered in 2 min 01')).toBeInTheDocument();
    expect(screen.getByText('oom on kite6')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(useSessionStore.getState().view).toBe('detail');
    expect(useSessionStore.getState().selectedRenderId).toBe('r2');
  });

  it('starts one launch at a time and keeps clips out of the image roles', async () => {
    const user = userEvent.setup();
    client.plan.mockResolvedValue(plan);
    let answer: (row: unknown) => void = () => undefined;
    client.render.start.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    useAssetsStore.setState({ assets: [{ sha256: 'a'.repeat(64), kind: 'image', media_type: 'image/png', size_bytes: 1, added_at: 1, label: 'dawn.png' }, { sha256: 'b'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1, label: 'clip.mp4' }], count: 2 });
    renderWithTheme(<Compose />);
    await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'A red fox');
    await user.click(screen.getByRole('button', { name: 'Plan' }));
    await screen.findByTestId('plan');
    await user.click(screen.getByRole('button', { name: /Render/ }));
    expect(screen.getByRole('button', { name: /Render/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Render/ }));
    expect(client.render.start).toHaveBeenCalledTimes(1);
    answer({ operation_id: 'r1', state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    await waitFor(() => {
      expect(screen.getByText('take · seed 7')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: '+ reference' }));
    await user.click(screen.getByRole('radio', { name: 'start frame' }));
    expect(screen.getByRole('button', { name: 'clip.mp4' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'dawn.png' })).toBeEnabled();
    await user.click(screen.getByRole('radio', { name: 'reference' }));
    expect(screen.getByRole('button', { name: 'clip.mp4' })).toBeEnabled();
  });

  it('keeps mine on a section the guide added by dropping it', async () => {
    const user = userEvent.setup();
    useComposerStore.getState().setPrompt('A red fox');
    client.refine.start.mockResolvedValue({ operation_id: 'ref1', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    client.refine.status.mockResolvedValue({
      operation_id: 'ref1',
      state: 'succeeded',
      submission: 'accepted',
      submitted_at: 1,
      updated_at: 2,
      stale: false,
      input_digest: 'd',
      result: { prompt: 'integrated_multimodal_description: A red fox trots.\noverall_soundscape: Wind.', prompt_path: 'p', guide: 'base', guide_sha256: 'g', model: 'qwen', mode: 't2va', elapsed_seconds: 3, truncated: false },
    });
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: 'Refine with guides' }));
    await screen.findByText('overall_soundscape');
    const keeps = screen.getAllByRole('button', { name: 'Keep mine' });
    await user.click(keeps[1] as HTMLElement);
    await user.click(screen.getAllByRole('button', { name: 'Accept' })[0] as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Use my choices' }));
    expect(useComposerStore.getState().prompt).toBe('integrated_multimodal_description: A red fox trots.');
  });

  it('starts one refinement at a time and surfaces a refused cancel', async () => {
    const user = userEvent.setup();
    useComposerStore.getState().setPrompt('A red fox');
    let answer: (row: unknown) => void = () => undefined;
    client.refine.start.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    useRenderStore.setState({ rows: [{ operation_id: 'run', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd', input: { prompt: 'x', seed: 1 } }], listedAt: 1 });
    client.render.cancel.mockRejectedValue(new Error('unknown operation'));
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: 'Refine with guides' }));
    expect(screen.getByRole('button', { name: 'Refine with guides' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Refine with guides' }));
    expect(client.refine.start).toHaveBeenCalledTimes(1);
    answer({ operation_id: 'ref1', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(useNoticesStore.getState().notices.map((notice) => notice.title)).toContain('unknown operation');
    });
  });

  it('keeps a section the guide left out unless its omission is accepted', async () => {
    const user = userEvent.setup();
    useComposerStore.getState().setPrompt('integrated_multimodal_description: A fox.\noverall_soundscape: Wind.\nnon_diegetic_music: None.');
    client.refine.start.mockResolvedValue({ operation_id: 'ref1', state: 'running', submission: 'accepted', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    client.refine.status.mockResolvedValue({
      operation_id: 'ref1',
      state: 'succeeded',
      submission: 'accepted',
      submitted_at: 1,
      updated_at: 2,
      stale: false,
      input_digest: 'd',
      result: { prompt: 'integrated_multimodal_description: A red fox trots.\nnon_diegetic_music: A low drone.', prompt_path: 'p', guide: 'base', guide_sha256: 'g', model: 'qwen', mode: 't2va', elapsed_seconds: 3, truncated: false, warnings: ['missing section overall_soundscape'] },
    });
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: 'Refine with guides' }));
    expect(await screen.findByText('overall_soundscape')).toBeInTheDocument();
    expect(screen.getByText('the guide left this section out')).toBeInTheDocument();
    // The omitted section sits between the two the guide kept, as it did in mine.
    const accepts = screen.getAllByRole('button', { name: 'Accept' });
    expect(accepts).toHaveLength(2);
    await user.click(accepts[0] as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Keep it' }));
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    await user.click(screen.getByRole('button', { name: 'Use my choices' }));
    expect(useComposerStore.getState().prompt).toBe('integrated_multimodal_description: A red fox trots.\noverall_soundscape: Wind.\nnon_diegetic_music: A low drone.');
  });

  it('offers Add files in an empty picker and runs one same-seed rerun at a time', async () => {
    const user = userEvent.setup();
    useAssetsStore.setState({ assets: [], count: 0 });
    useRenderStore.setState({
      rows: [{ operation_id: 'r2', state: 'succeeded', submission: 'accepted', submitted_at: 2, updated_at: 3, finished_at: 3, stale: false, input_digest: 'd', input: { prompt: 'Rain', seed: 3, plan_digest: 'p'.repeat(64) }, result: { job_id: 'j', video_path: 'renders/r2.mp4', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46 } }],
      listedAt: 1,
    });
    let answer: (row: unknown) => void = () => undefined;
    client.render.start.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    // A same-seed rerun plans its recorded request afresh.
    client.plan.mockResolvedValue(plan);
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: '+ reference' }));
    expect(screen.getByRole('button', { name: 'Add files' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Same seed' }));
    expect(screen.queryByRole('button', { name: 'Same seed' })).toBeNull();
    await waitFor(() => { expect(client.render.start).toHaveBeenCalledTimes(1); });
    answer({ operation_id: 'again', state: 'queued', submission: 'pending', submitted_at: 1, updated_at: 1, stale: false, input_digest: 'd' });
    expect(await screen.findByRole('button', { name: 'Same seed' }, { timeout: 8000 })).toBeInTheDocument();
  });

  it('counts a long prompt down and withholds plan and render past the bound', () => {
    renderWithTheme(<Compose />);
    const area = screen.getByRole('textbox', { name: 'Prompt' });
    // Nothing to see until the bound is close.
    expect(screen.queryByLabelText('Prompt length')).toBeNull();
    fireEvent.change(area, { target: { value: 'x'.repeat(7600) } });
    expect(screen.getByLabelText('Prompt length')).toHaveTextContent('7600 / 8000');
    expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
    fireEvent.change(area, { target: { value: 'x'.repeat(8100) } });
    expect(screen.getByLabelText('Prompt length')).toHaveTextContent('8100 / 8000');
    // A prompt the child would refuse is not offered to it.
    expect(screen.getByRole('button', { name: 'Plan' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Render' })).toBeDisabled();
    expect(screen.getByText('100 characters over the limit')).toBeInTheDocument();
    // Refine sends the same prompt to the same bound, so it waits too.
    expect(screen.getByRole('button', { name: 'Refine with guides' })).toBeDisabled();
    // A prompt of emoji is counted the child's way, so it is not refused here.
    fireEvent.change(area, { target: { value: '🦊'.repeat(4001) } });
    expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
    expect(screen.queryByLabelText('Prompt length')).toBeNull();
  });

  it('sets quality as one choice of adapter and steps', async () => {
    const user = userEvent.setup();
    useReadinessStore.setState({
      report: {
        ready: true,
        api_reachable: true,
        default_model: 'minimax/h3-int8',
        clip_seconds: [4, 15],
        qualities: [
          { model: 'minimax/h3-int8', name: 'draft', title: 'Draft', adapter: 'turbo_4step', steps: 4, note: '4 steps · turbo_4step', estimated_seconds: 300 },
          { model: 'minimax/h3-int8', name: 'standard', title: 'Standard', adapter: 'turbo_8step', steps: 8, note: '8 steps · turbo_8step', estimated_seconds: 600 },
          { model: 'minimax/h3-int8', name: 'best', title: 'Best', adapter: null, steps: 20, note: '20 steps · no adapter', estimated_seconds: 1500 },
        ],
      },
    });
    renderWithTheme(<Compose />);
    // Unset, the planner takes the cheapest, so that is what the slate says.
    expect(screen.getByText('Draft · ~5 min')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /quality/ }));
    await user.click(screen.getByRole('radio', { name: 'Standard' }));
    // One choice sets the pair the planner reads.
    expect(useComposerStore.getState().lora).toBe('turbo_8step');
    expect(useComposerStore.getState().steps).toBe(8);
    expect(screen.getByText('Standard · ~10 min')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Best' }));
    expect(useComposerStore.getState().lora).toBeNull();
    expect(useComposerStore.getState().steps).toBe(20);
    // A strength carried in from another take does not follow a new adapter.
    useComposerStore.getState().setLoraStrength(0.8);
    await user.click(screen.getByRole('radio', { name: 'Draft' }));
    expect(useComposerStore.getState().loraStrength).toBeNull();
    // A changed pair stays on its preset, read as a change against it, and
    // choosing the preset again goes back to it: no setting is ever inert.
    act(() => { useComposerStore.getState().setSteps(11); });
    expect(screen.getByRole('radio', { name: 'Draft' })).toBeChecked();
    // Without the card's engine facts there is no figure for the change.
    expect(screen.getByText('Draft + 1 change')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Draft' }));
    expect(useComposerStore.getState()).toMatchObject({ lora: 'turbo_4step', steps: 4, quality: 'draft' });
    await user.click(screen.getByRole('radio', { name: 'Standard' }));
    expect(useComposerStore.getState().steps).toBe(8);
  });

  it('unfolds the engine tier from the preset, and every change moves the cost and reads as a delta', async () => {
    const user = userEvent.setup();
    useReadinessStore.setState({
      report: {
        ready: true,
        api_reachable: true,
        default_model: 'minimax/h3-int8',
        clip_seconds: [4, 15],
        qualities: [
          { model: 'minimax/h3-int8', name: 'draft', title: 'Draft', adapter: 'turbo_4step', steps: 4, note: '', estimated_seconds: 272 },
          { model: 'minimax/h3-int8', name: 'standard', title: 'Standard', adapter: 'turbo_8step', steps: 8, note: '', estimated_seconds: 364 },
          { model: 'minimax/h3-int8', name: 'best', title: 'Best', adapter: null, steps: 20, note: '', estimated_seconds: 640 },
        ],
        engines: [
          {
            model: 'minimax/h3-int8',
            default_steps: 20,
            canvas_multiple: 32,
            trained_short_edge: 768,
            draft_short_edge: 480,
            max_pixels: 1032192,
            adapters: [
              { name: 'turbo_4step', steps: 4, strength: 1, modes: ['t2va', 'fl2va'] },
              { name: 'turbo_8step', steps: 8, strength: 1, modes: ['t2va', 'fl2va'] },
            ],
            default_seconds: 4,
            fps: 24,
            frame_grid_multiple: 17,
            frame_grid_offset: 5,
            samplers: ['res_multistep'],
            sampler_passes: [[1, 0]],
            // The host has rendered this card once, at the trained 16:9 canvas.
            speed: {
              host: 'kite6',
              renders: 1,
              points: [{ volume: 1344 * 768 * 107, seconds_per_pass: 120, renders: 1 }],
              start_seconds: 30,
              tail_seconds: 30,
              grow_exponent: 1.5,
              shrink_exponent: 1,
            },
          },
        ],
      },
    });
    useComposerStore.getState().setAspect('16:9');
    renderWithTheme(<Compose />);
    const slate = screen.getByRole('button', { name: /quality/ });
    // 30 s to start, 8 evaluations of 120 s at the canvas the host learned,
    // and a 30 s tail: 1020 s, 17 minutes.
    await user.click(slate);
    await user.click(screen.getByRole('radio', { name: 'Standard' }));
    expect(slate).toHaveTextContent('Standard · ~17 min');
    await user.click(screen.getByRole('button', { name: /^engine/ }));
    expect(screen.getByLabelText('Steps')).toHaveValue('8');
    // A draft canvas: the same ratio at the draft edge, cheaper, and said.
    await user.click(within(screen.getByRole('group', { name: 'Canvas' })).getByRole('radio', { name: 'Draft' }));
    expect(screen.getByText(/864×480 · 0.41 MP/)).toBeInTheDocument();
    // 864x480 is 0.40 of the learned canvas, scaled down linearly:
    // 30 + 8 x 48.2 + 30 is about 7 minutes.
    expect(slate).toHaveTextContent('Standard + 1 change · ~7 min');
    expect(screen.getByRole('button', { name: /frame/ })).toHaveTextContent('16:9 · draft');
    // More steps on the same adapter: a second change, and the cost follows.
    const steps = screen.getByLabelText('Steps');
    await user.clear(steps);
    await user.type(steps, '12');
    expect(slate).toHaveTextContent('Standard + 2 changes · ~11 min');
    expect(screen.getByText('was 8')).toBeInTheDocument();
    // The preset keeps its selection through both.
    expect(within(screen.getByRole('group', { name: 'Quality' })).getByRole('radio', { name: 'Standard' })).toBeChecked();
    expect(useComposerStore.getState().request()).toMatchObject({ aspect_ratio: '16:9', canvas: 'draft', lora: 'turbo_8step', steps: 12 });
    // One field back, then all of them.
    await user.click(screen.getByRole('button', { name: 'Reset steps to the preset' }));
    expect(useComposerStore.getState().steps).toBe(8);
    expect(slate).toHaveTextContent('Standard + 1 change');
    await user.click(screen.getByRole('button', { name: 'Reset to preset' }));
    expect(useComposerStore.getState()).toMatchObject({ quality: 'standard', lora: 'turbo_8step', steps: 8, canvas: null, size: null, aspect: '16:9' });
    expect(slate).toHaveTextContent('Standard · ~17 min');
    // Dropping the adapter runs the full schedule, and there is no strength.
    await user.click(screen.getByRole('button', { name: 'Adapter' }));
    await user.click(screen.getByRole('button', { name: /^none/ }));
    expect(useComposerStore.getState()).toMatchObject({ lora: null, steps: 20, quality: 'standard' });
    expect(screen.getByText('no adapter')).toBeInTheDocument();
    // Twenty steps with no adapter is Best's pair, but the shot stays on Standard.
    expect(within(screen.getByRole('group', { name: 'Quality' })).getByRole('radio', { name: 'Standard' })).toBeChecked();
    expect(slate).toHaveTextContent('Standard + 2 changes');
  });

  it('offers the settings of the card the shot will render on', () => {
    useReadinessStore.setState({
      report: {
        ready: true,
        api_reachable: true,
        default_model: 'minimax/h3-fl2va',
        clip_seconds: [4, 15],
        qualities: [
          { model: 'minimax/h3-fl2va', name: 'draft', title: 'Draft', adapter: 'turbo_fl2v', steps: 4, note: '4 steps', estimated_seconds: 300 },
          { model: 'minimax/h3-ref2va', name: 'draft', title: 'Draft', adapter: 'turbo_ref2v', steps: 4, note: '4 steps', estimated_seconds: 300 },
        ],
      },
    });
    renderWithTheme(<Compose />);
    // No plan yet, so the default card's settings are the ones on offer.
    expect(screen.getByText('Draft · ~5 min')).toBeInTheDocument();
    expect(useReadinessStore.getState().report?.qualities).toHaveLength(2);
  });
  it('follows a clip where the card derives a guide, and hides the control where it cannot', async () => {
    const user = userEvent.setup();
    const engine = { model: 'minimax/h3-int8', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, default_control_strength: 1, control_strength_bounds: [0, 10] as [number, number], default_control_window: [0, 1] as [number, number] };
    useAssetsStore.setState({ assets: [{ sha256: 'b'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1, label: 'dancer.mp4' }], count: 1 });
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', clip_seconds: [4, 15], engines: [{ ...engine, guides: [] }] } });
    const { unmount } = renderWithTheme(<Compose />);
    expect(screen.queryByRole('button', { name: /follows/ })).toBeNull();
    unmount();
    useReadinessStore.setState({
      report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', clip_seconds: [4, 15], engines: [{ ...engine, guides: [{ kind: 'pose', modes: ['t2va'] }, { kind: 'edges', modes: ['t2va'] }], default_guide: 'pose' }] },
    });
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: /follows\s*off/ }));
    await user.click(screen.getByRole('button', { name: 'Clip to follow' }));
    await user.click(screen.getByRole('button', { name: /dancer\.mp4/ }));
    expect(useComposerStore.getState().references).toEqual([{ role: 'control', sha256: 'b'.repeat(64), label: 'dancer.mp4', kind: 'video' }]);
    expect(screen.getByRole('button', { name: /follows\s*pose · dancer\.mp4/ })).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Follows' })).getByText('Edges'));
    await user.type(screen.getByRole('textbox', { name: 'Follow strength' }), '0.6');
    await user.tab();
    expect(useComposerStore.getState().request()).toMatchObject({ control_kind: 'edges', control_strength: 0.6 });
    // Following a clip leaves the mode to the rest of the shot.
    expect(screen.getByRole('button', { name: /follows\s*edges · dancer\.mp4/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stop following' }));
    expect(useComposerStore.getState().references).toEqual([]);
    expect(useComposerStore.getState().request().control_kind).toBeUndefined();
  });

  it('reads a painted region on the slate, edits its strength, and stops regenerating', async () => {
    const user = userEvent.setup();
    const engine = { model: 'minimax/h3-int8', default_steps: 20, canvas_multiple: 32, trained_short_edge: 768, draft_short_edge: 480, default_seconds: 4, fps: 24, default_control_strength: 1, control_strength_bounds: [0, 10] as [number, number], default_control_window: [0, 1] as [number, number] };
    useReadinessStore.setState({ report: { ready: true, api_reachable: true, default_model: 'minimax/h3-int8', clip_seconds: [4, 15], engines: [engine] } });
    renderWithTheme(<Compose />);
    expect(screen.queryByRole('button', { name: /^region/ })).toBeNull();
    act(() => {
      useComposerStore.getState().setRegion({
        mask: { role: 'mask', sha256: 'b'.repeat(64), label: 'region · take · seed 7', kind: 'image' },
        source: { role: 'source', sha256: 'c'.repeat(64), label: 'take · seed 7', kind: 'video' },
      });
    });
    await user.click(screen.getByRole('button', { name: /^region\s*painted · take · seed 7/ }));
    expect(screen.getByRole('img', { name: /painted region/ })).toHaveAttribute('src', `http://127.0.0.1:1/s/t/media/assets/${'b'.repeat(64)}`);
    await user.type(screen.getByRole('textbox', { name: 'Region strength' }), '0.7');
    await user.tab();
    expect(useComposerStore.getState().request()).toMatchObject({ control_strength: 0.7 });
    await user.click(screen.getByRole('button', { name: 'Stop regenerating' }));
    expect(useComposerStore.getState().references).toEqual([]);
    expect(screen.queryByRole('button', { name: /^region/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop regenerating' })).toBeNull();
  });

  it('disarms the hero delete when a newer take takes the hero', async () => {
    const user = userEvent.setup();
    const older = { operation_id: 'r1', state: 'succeeded', submission: 'accepted', submitted_at: 1, updated_at: 2, finished_at: 2, stale: false, input_digest: 'd', input: { prompt: 'Rain', seed: 3 }, result: { job_id: 'j1', video_path: 'renders/r1.mp4', sha256: 's', size_bytes: 1, width: 768, height: 768, frame_count: 107, fps: 24, seconds: 4.46, audio_channels: 2 } } as const;
    useRenderStore.setState({ rows: [older], listedAt: 1 });
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: /^Delete Rain$/ }));
    expect(screen.getByRole('button', { name: 'Delete Rain for good' })).toBeInTheDocument();
    // A render finishes while the control is armed: the newer take is the
    // hero now, and its delete has never been pressed.
    act(() => {
      useRenderStore.setState({ rows: [{ ...older, operation_id: 'r2', submitted_at: 5, updated_at: 6, finished_at: 6, input: { prompt: 'Snow', seed: 4 } }, older] });
    });
    expect(screen.queryByRole('button', { name: /for good$/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Delete Snow$/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('plays the latest take where it sits, without leaving compose', async () => {
    const user = userEvent.setup();
    useRenderStore.setState({
      rows: [{ operation_id: 'r2', state: 'succeeded', submission: 'accepted', submitted_at: 2, updated_at: 3, finished_at: 3, stale: false, input_digest: 'd', input: { prompt: 'Rain', seed: 3 }, result: { job_id: 'j', video_path: 'renders/r2.mp4', sha256: 's', size_bytes: 1, width: 1344, height: 768, frame_count: 107, fps: 24, seconds: 4.46, audio_channels: 2 } }],
      listedAt: 1,
    });
    renderWithTheme(<Compose />);
    await user.click(screen.getByRole('button', { name: /^Play / }));
    expect(useSessionStore.getState().view).toBe('compose');
    expect(screen.getByRole('button', { name: /mute/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /fullscreen/i })).toBeInTheDocument();
  });
});
