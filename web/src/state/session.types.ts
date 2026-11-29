/** The screens of the studio. */
export type View = 'compose' | 'renders' | 'library' | 'settings' | 'detail' | 'graph';

/** Where a shot is written: the node graph, or the simple form. Both are the Compose tab. */
export type Workspace = 'graph' | 'compose';

/** What the page remembers between interactions; nothing here leaves the browser. */
export interface SessionState {
  /** The screen in view. */
  view: View;
  /** The workspace the Compose tab opens on; the operator's last choice, Simple by default. */
  workspace: Workspace;
  /** The screen a take's detail returns to: where it was opened from. */
  returnView: View;
  /** The render a detail view shows. */
  selectedRenderId: string | null;
  /** The render operation the page last started, to scroll and highlight it. */
  freshRenderId: string | null;
  /**
   * The takes of the shot being written: those it started, or the take it was
   * opened from. The graph shows and compares against these, never another
   * shot's takes.
   */
  draftTakes: string[];
  /** Changes only for a new shot, so draft-local editors and launch state remount together. */
  draftVersion: number;
  /** Opens a fresh document in the chosen workspace without changing running operations. */
  newDraft: () => void;
  /** Shows a screen; `compose` and `graph` both mean the Compose tab, on the chosen workspace. */
  showView: (view: View) => void;
  /** Chooses where shots are written, remembers it in this browser, and shows it. */
  chooseWorkspace: (workspace: Workspace) => void;
  /** Opens a render's detail, remembering where it was opened from. */
  openRender: (operationId: string) => void;
  markFreshRender: (operationId: string | null) => void;
  /** Records takes the shot started. */
  addDraftTakes: (operationIds: string[]) => void;
  /** Makes these the shot's takes, as when a take is opened in compose; the draft becomes a new one. */
  setDraftTakes: (operationIds: string[]) => void;
}
