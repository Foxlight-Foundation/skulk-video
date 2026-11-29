import { create } from 'zustand';
import type { SessionState, View, Workspace } from './session.types';

/** Where the operator's workspace choice is kept in this browser. */
export const WORKSPACE_KEY = 'skulk-studio-workspace';

/**
 * The workspace the page opens on: the operator's last choice, else Simple.
 *
 * Simple is the default because a newcomer is welcomed there and writes a
 * shot in plain words; the graph is one click away for people who think in
 * nodes. The choice is a per-browser convenience, so storage that is
 * missing or refuses is the default, never an error.
 */
export const storedWorkspace = (): Workspace => {
  try {
    return globalThis.localStorage.getItem(WORKSPACE_KEY) === 'graph' ? 'graph' : 'compose';
  } catch {
    return 'compose';
  }
};

const remember = (workspace: Workspace): void => {
  try {
    globalThis.localStorage.setItem(WORKSPACE_KEY, workspace);
  } catch {
    // A browser that refuses storage keeps the choice for this page only.
  }
};

/** Where the takes of the shot being written are kept, beside the persisted draft. */
export const DRAFT_TAKES_KEY = 'skulk-studio-draft-takes';

// A shot's takes are its newest few; a sweep never needs the graph to keep more.
const DRAFT_TAKES_KEPT = 24;

/**
 * The takes of the persisted draft, so a reload shows the shot's own takes
 * as the draft itself survives one. Storage that is missing, refuses or
 * holds something else reads as no takes.
 */
export const storedDraftTakes = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(globalThis.localStorage.getItem(DRAFT_TAKES_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string').slice(-DRAFT_TAKES_KEPT) : [];
  } catch {
    return [];
  }
};

const keepDraftTakes = (operationIds: string[]): string[] => {
  const kept = operationIds.slice(-DRAFT_TAKES_KEPT);
  try {
    globalThis.localStorage.setItem(DRAFT_TAKES_KEY, JSON.stringify(kept));
  } catch {
    // A browser that refuses storage keeps the takes for this page only.
  }
  return kept;
};

/**
 * Page session state. Stores are Zustand `create` calls, one per concern,
 * typed by a sibling `.types.ts`; components read them through selectors so
 * a change in one slice does not re-render the rest of the page.
 */
export const useSessionStore = create<SessionState>()((set, get) => {
  const workspace = storedWorkspace();
  return {
    view: workspace,
    workspace,
    returnView: workspace,
    selectedRenderId: null,
    freshRenderId: null,
    draftTakes: storedDraftTakes(),
    draftVersion: 0,
    newDraft: () => {
      const workspace = get().workspace;
      set({ view: workspace, returnView: workspace, selectedRenderId: null, freshRenderId: null, draftTakes: keepDraftTakes([]), draftVersion: get().draftVersion + 1 });
    },
    // Navigation never changes the workspace: a control that goes to the
    // Compose tab (a new render, an attached asset, editing a take's inputs)
    // lands on the workspace the operator chose, so the graph and the simple
    // form are only ever swapped by choosing one.
    showView: (view: View) => {
      set({ view: view === 'graph' || view === 'compose' ? get().workspace : view });
    },
    chooseWorkspace: (workspace: Workspace) => {
      remember(workspace);
      set({ view: workspace, workspace });
    },
    openRender: (operationId) => {
      const from = get().view;
      set({ view: 'detail', selectedRenderId: operationId, returnView: from === 'detail' ? get().returnView : from });
    },
    markFreshRender: (operationId) => {
      set({ freshRenderId: operationId });
    },
    addDraftTakes: (operationIds) => {
      set({ draftTakes: keepDraftTakes([...get().draftTakes, ...operationIds.filter((id) => !get().draftTakes.includes(id))]) });
    },
    setDraftTakes: (operationIds) => {
      // Another take loaded into compose is another shot: the draft's
      // identity moves on, so a launch still settling for the old shot
      // cannot join this one.
      set({ draftTakes: keepDraftTakes([...operationIds]), draftVersion: get().draftVersion + 1 });
    },
  };
});
