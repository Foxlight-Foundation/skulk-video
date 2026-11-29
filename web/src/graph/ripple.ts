import type { RenderPlan } from '../api';
import { estimateWord } from '../screens/Compose/facts';

/** The facts a new plan changed, by their label on the model node, with the estimate's move. */
export const planRipple = (previous: RenderPlan, next: RenderPlan): { labels: string[]; estimate: string | null } => {
  const labels: string[] = [];
  if (previous.mode !== next.mode) {
    labels.push('MODE');
  }
  if (previous.seconds !== next.seconds || previous.frames !== next.frames) {
    labels.push('LENGTH');
  }
  if (previous.width !== next.width || previous.height !== next.height) {
    labels.push('FRAME');
  }
  if (previous.steps !== next.steps || previous.adapter !== next.adapter) {
    labels.push('STEPS');
  }
  if (previous.seed !== next.seed) {
    labels.push('SEED');
  }
  if (previous.audio !== next.audio) {
    labels.push('AUDIO');
  }
  const before = estimateWord(previous.estimated_seconds);
  const after = estimateWord(next.estimated_seconds);
  return { labels, estimate: before !== null && after !== null && before !== after ? `${before} → ${after}` : null };
};
