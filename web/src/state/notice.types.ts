export interface NoticeState {
  /** The notice's text, once read. */
  text: string | null;
  loading: boolean;
  error: string | null;
  /** Reads the notice from the child; once read it is kept. */
  load: () => Promise<void>;
}
