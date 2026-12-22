import type { BookkeepingRecord } from "./types.ts";

export const DEFAULT_RECENT_PAGE_SIZE = 20;

export type RecentRecordsPage = {
  items: BookkeepingRecord[];
  total: number;
  page: number;
  totalPages: number;
  hasMore: boolean;
};

/** Returns cumulative pages (1..page) from records already sorted newest-first. */
export function paginateRecentRecords(
  sortedRecords: readonly BookkeepingRecord[],
  page: number,
  pageSize = DEFAULT_RECENT_PAGE_SIZE,
): RecentRecordsPage {
  const safePageSize = Math.max(1, Math.trunc(Number.isFinite(pageSize) ? pageSize : DEFAULT_RECENT_PAGE_SIZE));
  const total = sortedRecords.length;
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const safePage = Math.min(totalPages, Math.max(1, Math.trunc(Number.isFinite(page) ? page : 1)));
  const end = Math.min(total, safePage * safePageSize);
  return {
    items: sortedRecords.slice(0, end),
    total,
    page: safePage,
    totalPages,
    hasMore: end < total,
  };
}
