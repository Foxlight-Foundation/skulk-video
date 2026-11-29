export interface NewRenderButtonProps {
  /** Whether starting over would throw away work: a prompt or an attachment. */
  hasWork: () => boolean;
  /** Clears the shot and starts a new one. */
  onStart: () => void;
  'data-testid'?: string;
}
