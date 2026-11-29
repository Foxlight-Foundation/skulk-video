export interface AddFileProps {
  /** What the button says: `Add a clip`. */
  label: string;
  /** The file types offered, as an input's `accept`. */
  accept: string;
  /** The files chosen; called once per choice. */
  onFiles: (files: File[]) => void;
  /** A file is on its way; the button waits. */
  busy?: boolean;
  'data-testid'?: string;
}
