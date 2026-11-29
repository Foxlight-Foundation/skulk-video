import type { RenderRequest, RenderResult, Status } from '../api';
import { isActive, useNoticesStore, useSessionStore } from '../state';
import { takeMeta, takeTitle } from '../screens/Compose/facts';

type Row = Status<RenderRequest, RenderResult>;

/**
 * What to say when takes this page saw in flight settle: one notice for
 * the finished ones and one for the failed, so a sweep is one line rather
 * than a stack. A cancelled take was the person's own doing and says
 * nothing; a take first seen already settled (a reload) is not news.
 */
export const outcomeNotices = (previous: readonly Row[], current: readonly Row[]): { finished: Row[]; failed: Row[]; uncertain: Row[] } => {
  const wasActive = new Set(previous.filter(isActive).map((row) => row.operation_id));
  const settled = current.filter((row) => wasActive.has(row.operation_id) && !isActive(row));
  return {
    finished: settled.filter((row) => row.state === 'succeeded'),
    failed: settled.filter((row) => row.state === 'failed'),
    // A submission that never confirmed is not a failure: it is said quietly.
    uncertain: settled.filter((row) => row.state === 'interrupted' && row.submission !== 'accepted'),
  };
};

/** Tells the outcome of each settled batch, with Open for a single take and the Renders tab for several. */
export const tellOutcomes = (previous: readonly Row[], current: readonly Row[]): void => {
  const { finished, failed, uncertain } = outcomeNotices(previous, current);
  const notify = useNoticesStore.getState().notify;
  const open = (rows: Row[]) => () => {
    const [only] = rows;
    if (rows.length === 1 && only !== undefined) useSessionStore.getState().openRender(only.operation_id);
    else useSessionStore.getState().showView('renders');
  };
  const [first] = finished;
  if (first !== undefined) {
    notify({ tone: 'live', title: finished.length === 1 ? `${takeTitle(first)} finished` : `${String(finished.length)} takes finished`, ...(finished.length === 1 ? { body: takeMeta(first) } : {}), action: 'Open', onAction: open(finished) });
  }
  const [unsure] = uncertain;
  if (unsure !== undefined) {
    notify({ tone: 'info', title: uncertain.length === 1 ? `${takeTitle(unsure)} may not have started` : `${String(uncertain.length)} takes may not have started`, body: 'Skulk never confirmed the submission. Open it to check, or render it again.', action: 'Open', onAction: open(uncertain) });
  }
  const [lost] = failed;
  if (lost !== undefined) {
    notify({ tone: 'danger', title: failed.length === 1 ? `${takeTitle(lost)} failed` : `${String(failed.length)} takes failed`, body: failed.length === 1 ? lost.error ?? 'the render failed' : 'Open the Renders tab for each reason.', action: 'Open', onAction: open(failed) });
  }
};
