import { beforeEach, describe, expect, it } from 'vitest';
import { DRAFT_TAKES_KEY, storedDraftTakes, storedWorkspace, useSessionStore, WORKSPACE_KEY } from './session';

describe('session store', () => {
  beforeEach(() => {
    localStorage.removeItem(WORKSPACE_KEY);
    localStorage.removeItem(DRAFT_TAKES_KEY);
    useSessionStore.setState({ view: 'graph', workspace: 'graph', returnView: 'graph', selectedRenderId: null, freshRenderId: null, draftTakes: [] });
  });

  it('opens on the simple form unless the operator chose the graph', () => {
    // A newcomer meets one prompt and one button; the graph is a choice.
    expect(storedWorkspace()).toBe('compose');
    localStorage.setItem(WORKSPACE_KEY, 'graph');
    expect(storedWorkspace()).toBe('graph');
    localStorage.setItem(WORKSPACE_KEY, 'something else');
    expect(storedWorkspace()).toBe('compose');
  });

  it('remembers the workspace chosen, and only a workspace', () => {
    useSessionStore.getState().chooseWorkspace('compose');
    expect(useSessionStore.getState()).toMatchObject({ view: 'compose', workspace: 'compose' });
    expect(localStorage.getItem(WORKSPACE_KEY)).toBe('compose');
    useSessionStore.getState().showView('library');
    expect(useSessionStore.getState()).toMatchObject({ view: 'library', workspace: 'compose' });
    expect(localStorage.getItem(WORKSPACE_KEY)).toBe('compose');
  });

  it('goes to the Compose tab on the chosen workspace without choosing one', () => {
    // A new render, an attached asset or a take's inputs lead to Compose:
    // a graph operator lands on the graph, and nothing is remembered.
    useSessionStore.getState().showView('renders');
    useSessionStore.getState().showView('compose');
    expect(useSessionStore.getState()).toMatchObject({ view: 'graph', workspace: 'graph' });
    expect(localStorage.getItem(WORKSPACE_KEY)).toBeNull();
    useSessionStore.getState().chooseWorkspace('compose');
    useSessionStore.getState().showView('library');
    useSessionStore.getState().showView('graph');
    expect(useSessionStore.getState()).toMatchObject({ view: 'compose', workspace: 'compose' });
    expect(localStorage.getItem(WORKSPACE_KEY)).toBe('compose');
  });

  it('keeps the takes of the shot being drafted, and forgets them on a new draft', () => {
    useSessionStore.getState().addDraftTakes(['a1', 'b2']);
    useSessionStore.getState().addDraftTakes(['b2', 'c3']);
    expect(useSessionStore.getState().draftTakes).toEqual(['a1', 'b2', 'c3']);
    // Editing a take in compose makes that take the draft's own.
    useSessionStore.getState().setDraftTakes(['z9']);
    expect(useSessionStore.getState().draftTakes).toEqual(['z9']);
    // They survive a reload, as the draft does.
    expect(storedDraftTakes()).toEqual(['z9']);
    useSessionStore.getState().newDraft();
    expect(useSessionStore.getState().draftTakes).toEqual([]);
    expect(storedDraftTakes()).toEqual([]);
    localStorage.setItem(DRAFT_TAKES_KEY, '{"not": "a list"}');
    expect(storedDraftTakes()).toEqual([]);
  });

  it('switches views and remembers the fresh render', () => {
    useSessionStore.getState().showView('renders');
    useSessionStore.getState().markFreshRender('cc1aa1b6');
    expect(useSessionStore.getState().view).toBe('renders');
    expect(useSessionStore.getState().freshRenderId).toBe('cc1aa1b6');
    useSessionStore.getState().markFreshRender(null);
    expect(useSessionStore.getState().freshRenderId).toBeNull();
  });

  it('opens a render in the detail view and returns to where it came from', () => {
    useSessionStore.getState().openRender('7eebfdc1');
    expect(useSessionStore.getState()).toMatchObject({ view: 'detail', selectedRenderId: '7eebfdc1', returnView: 'graph' });
    // Opening another take from the detail keeps the original origin.
    useSessionStore.getState().openRender('8aa1');
    expect(useSessionStore.getState().returnView).toBe('graph');
    useSessionStore.getState().showView('renders');
    useSessionStore.getState().openRender('9bb2');
    expect(useSessionStore.getState().returnView).toBe('renders');
  });
});
