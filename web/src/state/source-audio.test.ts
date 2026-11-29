import { describe, expect, it } from 'vitest';
import type { AssetRecord } from '../api';
import { useComposerStore } from './composer';
import { attachSourceAudio } from './source-audio';

const clip: AssetRecord = { sha256: 'a'.repeat(64), kind: 'video', media_type: 'video/mp4', size_bytes: 1, added_at: 1, label: 'source.mp4' };
const sound: AssetRecord = { sha256: 'b'.repeat(64), kind: 'audio', media_type: 'audio/wav', size_bytes: 1, added_at: 1, label: 'voice.wav' };

describe('attaching source audio', () => {
  it.each([
    ['a retake', { pipeline: 'retake' as const, editing: { operation: 'retake' as const, start_seconds: 0, end_seconds: 1 } }],
    ['inpainting', { pipeline: 'inpaint' as const, inpainting: { left: 0, top: 0 } }],
    ['motion paths', { pipeline: 'motion_tracks' as const, motion_tracks: { adapter_strength: 1, guide_strength: 1 } }],
  ])('ends %s the shot held, so the shot can be planned', (_name, workflow) => {
    useComposerStore.getState().load({ prompt: 'a fox', model: 'ltx', ...workflow, references: [{ role: 'source', asset_sha256: clip.sha256 }] }, [clip, sound]);
    attachSourceAudio(sound);
    const state = useComposerStore.getState();
    expect(state.workflow).toMatchObject({ audio_conditioning: { start_seconds: 0 }, pipeline: 'distilled_two_stage', editing: null, inpainting: null, motion_tracks: null, union_control: null });
    expect(state.references.map((reference) => [reference.role, reference.kind])).toEqual([['reference', 'audio']]);
  });
});
