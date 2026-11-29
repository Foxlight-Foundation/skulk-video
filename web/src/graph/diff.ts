import type { RenderRequest } from '../api';
import { decoderWord, workflowWord } from '../screens/Compose/facts';

const word = (value: string | number | boolean | null | undefined, blank: string): string => (value === undefined || value === null ? blank : String(value));

/**
 * What the shot changed since a request was rendered, as short mono facts
 * for the bar under the graph: `length 4 s → 8 s`, `prompt`. Nothing when
 * nothing moved, or when there is no take to measure against.
 * `defaultModel` is the fleet's default card, which a draft without a
 * chosen card renders on.
 */
export const requestDiff = (current: RenderRequest, previous: RenderRequest | undefined, defaultModel: string | null = null): string[] => {
  if (previous === undefined) {
    return [];
  }
  const out: string[] = [];
  if (current.prompt !== previous.prompt) {
    out.push('prompt');
  }
  if ((current.mode ?? null) !== (previous.mode ?? null)) {
    out.push(`mode ${word(previous.mode, 'auto')} → ${word(current.mode, 'auto')}`);
  }
  if ((current.seconds ?? null) !== (previous.seconds ?? null)) {
    out.push(`length ${word(previous.seconds, 'default')} → ${word(current.seconds, 'default')}${current.seconds === undefined || current.seconds === null ? '' : ' s'}`);
  }
  const frame = (request: RenderRequest): string => request.size ?? request.aspect_ratio ?? 'card';
  if (frame(current) !== frame(previous)) {
    out.push(`frame ${frame(previous)} → ${frame(current)}`);
  }
  if ((current.steps ?? null) !== (previous.steps ?? null) || (current.lora ?? null) !== (previous.lora ?? null) || (current.lora_strength ?? null) !== (previous.lora_strength ?? null)) {
    const quality = (request: RenderRequest): string =>
      `${word(request.steps, 'auto')}${request.lora === undefined || request.lora === null ? '' : ` · ${request.lora}`}${request.lora_strength === undefined || request.lora_strength === null ? '' : ` × ${String(request.lora_strength)}`}`;
    out.push(`quality ${quality(previous)} → ${quality(current)}`);
  }
  // The engine settings, each as its own fact: blank is the engine's default.
  const settings: [string, (request: RenderRequest) => string | number | null | undefined][] = [
    ['sampler', (request) => request.sampler],
    ['schedule', (request) => request.scheduler],
    ['video shift', (request) => request.video_shift],
    ['audio shift', (request) => request.audio_shift],
    ['reference sizing', (request) => request.reference_fidelity],
    ['follows', (request) => request.control_kind],
    // One ControlNet reads a followed clip and a painted region alike, so
    // its strength and window are named for it rather than for either.
    ['ControlNet strength', (request) => request.control_strength],
    ['ControlNet from', (request) => request.control_start],
    ['ControlNet until', (request) => request.control_end],
  ];
  for (const [name, read] of settings) {
    if ((read(current) ?? null) !== (read(previous) ?? null)) {
      out.push(`${name} ${word(read(previous), 'default')} → ${word(read(current), 'default')}`);
    }
  }
  // The LTX workflow, each choice as its own fact: blank is the card's default.
  const same = (left: unknown, right: unknown): boolean => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
  if ((current.pipeline ?? null) !== (previous.pipeline ?? null)) {
    out.push(`workflow ${workflowWord(previous.pipeline)} → ${workflowWord(current.pipeline)}`);
  }
  // The card's convolutional decoder is the default, so an explicit one and
  // none read the same and are not a change.
  if (decoderWord(current.decoder) !== decoderWord(previous.decoder)) {
    out.push(`decoder ${decoderWord(previous.decoder)} → ${decoderWord(current.decoder)}`);
  }
  if ((current.negative_prompt ?? '') !== (previous.negative_prompt ?? '')) {
    out.push('negative prompt');
  }
  if (!same(current.guidance, previous.guidance)) {
    out.push('guidance');
  }
  if ((current.generated_keyframe_interval ?? null) !== (previous.generated_keyframe_interval ?? null)) {
    out.push(`generated keyframe interval ${word(previous.generated_keyframe_interval, 'off')} → ${word(current.generated_keyframe_interval, 'off')}`);
  }
  const duration = (request: RenderRequest): string => ((request.duration ?? 'fixed') === 'auto' ? `automatic from ${word(request.duration_min_seconds, 'the shortest')}${request.duration_min_seconds == null ? '' : ' s'}` : 'fixed');
  if (duration(current) !== duration(previous)) {
    out.push(`duration ${duration(previous)} → ${duration(current)}`);
  }
  if (!same(current.editing, previous.editing)) {
    out.push(current.editing == null ? 'edit removed' : current.editing.operation === 'retake' ? 'retake region' : 'extend');
  }
  if (!same(current.prompt_relay, previous.prompt_relay)) {
    const before = previous.prompt_relay?.segments.length ?? 0;
    const after = current.prompt_relay?.segments.length ?? 0;
    // The same number of scenes means their words or shares moved.
    out.push(before === after ? 'scene prompts' : `scenes ${String(before)} → ${String(after)}`);
  }
  if (!same(current.audio_conditioning, previous.audio_conditioning)) {
    out.push(current.audio_conditioning == null ? 'source audio removed' : `source audio from ${String(current.audio_conditioning.start_seconds ?? 0)} s`);
  }
  if (!same(current.inpainting, previous.inpainting)) {
    out.push(current.inpainting == null ? 'inpainting removed' : `source at ${String(current.inpainting.left ?? 0)}, ${String(current.inpainting.top ?? 0)} px`);
  }
  if (!same(current.union_control, previous.union_control)) {
    out.push(current.union_control == null ? 'Union guide removed' : `${current.union_control.guide ?? 'pose'} guide`);
  }
  if (!same(current.motion_tracks, previous.motion_tracks)) {
    out.push(current.motion_tracks == null ? 'motion paths removed' : 'motion paths');
  }
  if ((current.temporal_upscalings ?? 0) !== (previous.temporal_upscalings ?? 0)) {
    out.push((current.temporal_upscalings ?? 0) > 0 ? 'double frame rate' : 'standard frame rate');
  }
  // An unlocked seed is drawn fresh each take, so only a chosen one is news.
  if (current.seed != null && current.seed !== (previous.seed ?? null)) {
    out.push(`seed ${word(previous.seed, 'auto')} → ${word(current.seed, 'auto')}`);
  }
  // A take records the card its plan chose, so a draft that follows the
  // default is compared as the card the default is now; against a take that
  // recorded no card, only a chosen card is news.
  const chosen = current.model ?? defaultModel;
  if (current.model != null ? current.model !== (previous.model ?? null) : chosen !== null && previous.model != null && chosen !== previous.model) {
    out.push(`model ${word(previous.model, 'default')} → ${word(chosen, 'default')}`);
  }
  if ((current.audio ?? true) !== (previous.audio ?? true)) {
    out.push(`audio ${(previous.audio ?? true) ? 'generated' : 'silent'} → ${(current.audio ?? true) ? 'generated' : 'silent'}`);
  }
  // The order of the references is part of the request: the plan digests
  // them in order and the render submits them in order, so it is compared.
  const refs = (request: RenderRequest): string => (request.references ?? []).map((reference) => `${reference.role}:${reference.asset_sha256}:${String(reference.at_seconds ?? '')}`).join(',');
  if (refs(current) !== refs(previous)) {
    out.push(`references ${String((previous.references ?? []).length)} → ${String((current.references ?? []).length)}`);
  }
  return out;
};
