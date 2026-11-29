import type { ReactNode } from 'react';

/** `muted` for types (IMG, AUD, H3), `star` for counts, `live` for what runs. */
export type TagTone = 'muted' | 'star' | 'live';

export interface TagProps {
  tone?: TagTone;
  children: ReactNode;
  'data-testid'?: string;
}
