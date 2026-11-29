import { create } from 'zustand';
import { getClient } from '../api/instance';
import { StudioApiError } from '../api';
import type { NoticeState } from './notice.types';

const message = (error: unknown): string => (error instanceof StudioApiError || error instanceof Error ? error.message : 'the notice could not be read');

/** The license notice the child serves, read once and kept for the session. */
export const useNoticeStore = create<NoticeState>()((set, get) => ({
  text: null,
  loading: false,
  error: null,
  load: async () => {
    if (get().text !== null || get().loading) {
      return;
    }
    set({ loading: true, error: null });
    try {
      set({ text: await getClient().media.noticeText(), loading: false });
    } catch (error: unknown) {
      set({ loading: false, error: message(error) });
    }
  },
}));
