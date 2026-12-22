import assert from "node:assert/strict";
import test from "node:test";
import { addRecord, sortRecordsDesc } from "../../src/features/bookkeeping/model.ts";
import { DEFAULT_RECENT_PAGE_SIZE, paginateRecentRecords } from "../../src/features/bookkeeping/pagination.ts";
import { createDefaultBookkeepingState } from "../../src/features/bookkeeping/storage.ts";

test("paginateRecentRecords pages sorted records cumulatively and clamps bounds", () => {
  assert.equal(DEFAULT_RECENT_PAGE_SIZE, 20);
  let state = createDefaultBookkeepingState();
  const start = new Date(2026, 11, 1, 9, 0, 0).getTime();
  for (let i = 0; i < 45; i += 1) {
    const res = addRecord(state, {
      kind: "expense",
      amount: "10",
      category: "餐饮",
      note: `row-${i}`,
    }, start + i * 60_000);
    assert.equal(res.ok, true);
    state = res.state;
  }

  const sorted = sortRecordsDesc(state.records);
  assert.equal(sorted[0].note, "row-44");
  assert.equal(sorted[44].note, "row-0");

  const page1 = paginateRecentRecords(sorted, 1, 20);
  assert.equal(page1.page, 1);
  assert.equal(page1.totalPages, 3);
  assert.equal(page1.total, 45);
  assert.equal(page1.hasMore, true);
  assert.equal(page1.items.length, 20);
  assert.equal(page1.items[0].note, "row-44");
  assert.equal(page1.items[19].note, "row-25");

  const page2 = paginateRecentRecords(sorted, 2, 20);
  assert.equal(page2.page, 2);
  assert.equal(page2.hasMore, true);
  assert.equal(page2.items.length, 40);
  assert.equal(page2.items[39].note, "row-5");

  const page3 = paginateRecentRecords(sorted, 99, 20);
  assert.equal(page3.page, 3);
  assert.equal(page3.hasMore, false);
  assert.equal(page3.items.length, 45);
  assert.equal(page3.items[44].note, "row-0");

  const empty = paginateRecentRecords([], 3, 20);
  assert.equal(empty.page, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.total, 0);
  assert.equal(empty.hasMore, false);
  assert.deepEqual(empty.items, []);

  const clampedLow = paginateRecentRecords(sorted, 0, 0);
  assert.equal(clampedLow.page, 1);
  assert.equal(clampedLow.totalPages, 45);
  assert.equal(clampedLow.items.length, 1);
});
