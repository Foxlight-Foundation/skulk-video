import { create } from 'zustand';
import type { Notice, NoticesState } from './notices.types';

/** How long a notice that is not a refusal stays. */
export const NOTICE_MS = 6000;

/** How many notices stand at once; the oldest passing one gives way first. */
export const NOTICES_SHOWN = 4;

let next = 1;

/**
 * The toasts: refusals, finished renders, what landed. A refusal stays until
 * it is closed, so it can be read and acted on; any other notice passes after
 * `NOTICE_MS`. The same refusal is never stacked twice.
 */
export const useNoticesStore = create<NoticesState>()((set, get) => ({
  notices: [],
  notify: (notice) => {
    // The same refusal is shown once; a notice with an action is about one
    // thing (a take that failed), so a second one is its own news.
    if (notice.tone === 'danger' && notice.action === undefined) {
      const same = get().notices.find((shown) => shown.tone === 'danger' && shown.action === undefined && shown.title === notice.title && shown.body === notice.body);
      if (same !== undefined) return same.id;
    }
    const id = next++;
    let notices: Notice[] = [...get().notices, { ...notice, id }];
    while (notices.length > NOTICES_SHOWN) {
      // The newest always shows; the oldest passing notice gives way first,
      // then the oldest refusal.
      const passing = notices.findIndex((shown) => shown.tone !== 'danger' && shown.id !== id);
      notices = notices.filter((_, index) => index !== (passing === -1 ? 0 : passing));
    }
    set({ notices });
    if (notice.tone !== 'danger') {
      setTimeout(() => {
        get().dismiss(id);
      }, NOTICE_MS);
    }
    return id;
  },
  dismiss: (id) => {
    set({ notices: get().notices.filter((notice) => notice.id !== id) });
  },
}));

/** Says something went wrong; it stays until closed. */
export const warn = (title: string, body?: string): void => {
  useNoticesStore.getState().notify({ tone: 'danger', title, ...(body === undefined ? {} : { body }) });
};

/** Says something happened. */
export const tell = (title: string, body?: string): void => {
  useNoticesStore.getState().notify({ tone: 'info', title, ...(body === undefined ? {} : { body }) });
};
