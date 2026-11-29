import type { RenderRequest, RenderResult, Status } from '../../api';
import { isActive } from '../../state';

type Row = Status<RenderRequest, RenderResult>;

/** `today`, `yesterday`, or the date, from a unix-seconds stamp. */
export const dayLabel = (submittedAt: number, now: number): string => {
  const day = new Date(submittedAt * 1000);
  const today = new Date(now);
  const startOf = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOf(today) - startOf(day)) / 86400000);
  if (days <= 0) {
    return 'today';
  }
  if (days === 1) {
    return 'yesterday';
  }
  return day.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** `5 h ago`, `12 min ago`, `just now`, `3 d ago`. */
export const agoWord = (submittedAt: number, now: number): string => {
  const seconds = Math.max(0, Math.floor(now / 1000) - submittedAt);
  if (seconds < 60) {
    return 'just now';
  }
  if (seconds < 3600) {
    return `${String(Math.floor(seconds / 60))} min ago`;
  }
  if (seconds < 86400) {
    return `${String(Math.floor(seconds / 3600))} h ago`;
  }
  return `${String(Math.floor(seconds / 86400))} d ago`;
};

/** The seeds of a sweep as a range: `seeds 7 to 10`. */
export const seedRange = (members: readonly Row[]): string => {
  const seeds = members.map((member) => member.input?.seed).filter((seed): seed is number => typeof seed === 'number');
  if (seeds.length === 0) {
    return 'seeds auto';
  }
  const low = Math.min(...seeds);
  const high = Math.max(...seeds);
  return low === high ? `seed ${String(low)}` : `seeds ${String(low)} to ${String(high)}`;
};

/** The counts of a sweep's members by state: `2 done · 1 running · 1 queued`. */
export const memberCounts = (members: readonly Row[]): string => {
  const counts = new Map<string, number>();
  for (const member of members) {
    const word = member.state === 'succeeded' ? 'done' : member.state === 'running' || member.state === 'queued' ? member.state : member.state === 'interrupted' ? 'interrupted' : 'stopped';
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return Array.from(counts, ([word, count]) => `${String(count)} ${word}`).join(' · ');
};

/** Minutes of fleet time the finished takes took. */
export const fleetMinutes = (rows: readonly Row[]): number =>
  Math.round(rows.reduce((sum, row) => sum + (row.result?.total_generation_time ?? 0), 0) / 60);

export type Filter = 'all' | 'succeeded' | 'failed' | 'running';

/** Rows the filter keeps. */
export const filtered = (rows: readonly Row[], filter: Filter): Row[] =>
  rows.filter((row) => {
    switch (filter) {
      case 'all':
        return true;
      case 'succeeded':
        return row.state === 'succeeded';
      case 'failed':
        // Cancelled takes and unconfirmed submissions are not failures.
        return row.state === 'failed';
      case 'running':
        return isActive(row);
    }
  });
