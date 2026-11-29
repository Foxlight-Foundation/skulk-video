export interface DropTargetProps {
  /** `Drop files here`. */
  title: string;
  /** Mono hint under it: `png · jpg · mp4 · wav`. */
  hint?: string | undefined;
  /** Files dropped on it. */
  onDrop: (files: readonly File[]) => void;
  /** Opens a file picker on click, when the screen offers one. */
  onPick?: (() => void) | undefined;
  'data-testid'?: string;
}
