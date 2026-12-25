import test from "node:test";
import assert from "node:assert/strict";
import "./runtime.mjs";

const { monthlyView } = await import("../pages/ledger/model.ts");

test("monthlyView filters rows and daily totals by category while listing available categories", () => {
  const res = {
    month: "2026-12",
    expenseCents: 6500,
    incomeCents: 0,
    balanceCents: -6500,
    totalCount: 2,
    nextCursor: null,
    daily: {
      "2026-12-24": { expenseCents: 6500, incomeCents: 0, netCents: -6500 },
    },
    records: [
      {
        id: "r1",
        kind: "expense",
        category: "餐饮",
        amountCents: 4500,
        note: "午饭",
        occurredAt: Date.parse("2026-12-24T04:00:00Z"),
      },
      {
        id: "r2",
        kind: "expense",
        category: "交通",
        amountCents: 2000,
        note: "地铁",
        occurredAt: Date.parse("2026-12-24T05:00:00Z"),
      },
    ],
  };

  const view = monthlyView(res, "2026-12", "2026-12-24", "Asia/Shanghai", "expense", "", "餐饮");
  assert.deepEqual(view.categories, ["交通", "餐饮"]);
  assert.equal(view.groups.length, 1);
  assert.equal(view.groups[0].rows.length, 1);
  assert.equal(view.groups[0].rows[0].category, "餐饮");
  assert.equal(view.groups[0].total, "-¥45.00");
  const day24 = view.days.find((d) => d.date === "2026-12-24");
  assert.equal(day24.value, "45");
});
