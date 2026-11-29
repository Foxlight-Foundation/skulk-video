import type { AssetRecord } from '../api';
import { useComposerStore } from './composer';

/**
 * Make a sound the LTX shot's source audio, as the panel's Source audio list
 * does: the sound becomes the shot's audio reference and the workflow takes
 * it as conditioning from its first second. Source audio is its own
 * workflow: a retake or extension, inpainting, motion paths or Union guides
 * the shot held end, as they do when the panel's workflow list changes, so
 * the shot can be planned.
 */
export const attachSourceAudio = (asset: AssetRecord): void => {
  useComposerStore.getState().setWorkflowSource('reference', asset);
  const { workflow, setWorkflow } = useComposerStore.getState();
  setWorkflow({ ...workflow, audio_conditioning: { start_seconds: 0 }, pipeline: 'distilled_two_stage', editing: null, inpainting: null, motion_tracks: null, union_control: null, temporal_upscalings: 0, duration: 'fixed', duration_min_seconds: null, generated_keyframe_interval: null, prompt_relay: null });
};
