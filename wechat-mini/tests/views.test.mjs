import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createMemoryStorage } from "./runtime.mjs";

const { localParts, timestamp } = await import("../services/date.ts");
const { annualView, monthlyView, stepMonth, totals } = await import("../pages/ledger/model.ts");
const { todoGroups, todoEdit } = await import("../pages/todos/model.ts");
const { withPendingItems, projectDetailView } = await import("../pages/projects/display.ts");
const { fetchLedgerMonth, fetchProjects, fetchProjectDetail } = await import("../services/api.ts");
const { setStorageAdapter, saveSession, readCache, writeCache, replaceView } = await import("../services/cache.ts");
const { loadPendingOps } = await import("../services/queue.ts");

const zone = "America/New_York";
const stamp = timestamp(zone, "2026-12-21", "23:30") + 12083;
const expense = { id: "a", kind: "expense", category: "餐饮", amountCents: 4605, note: "晚餐", occurredAt: stamp };
const income = { ...expense, id: "b", kind: "income", category: "工资", amountCents: 860000, note: "", occurredAt: stamp - 10000 };
const month = {
  mode: "month", month: "2026-12", expenseCents: 4605, incomeCents: 860000, balanceCents: 855395,
  records: [income, expense], totalCount: 2, nextCursor: null,
  daily: { "2026-12-21": { expenseCents: 4605, incomeCents: 860000 } },
  categories: { expense: ["餐饮"], income: ["工资"] },
};
const project = { id: "p", name: "示例", description: "", totalCount: 2, doneCount: 1 };
const items = [
  { id: "x", projectId: "p", title: "联调", status: "inProgress", note: "保留" },
  { id: "y", projectId: "p", title: "设计", status: "done", note: "" },
];
const event = (dataset = {}) => ({ currentTarget: { dataset } });
const tick = () => new Promise(resolve => setImmediate(resolve));

// Run real Page handlers and the request queue against isolated wx callbacks.
const pages = {};
for (const name of ["ledger", "todos", "projects", "home", "mine"]) {
  globalThis.Page = definition => { pages[name] = definition; };
  await import("../pages/" + name + "/index.ts");
}
delete globalThis.Page;

function page(name, data = {}) {
  const def = pages[name];
  return {
    ...def, data: { ...structuredClone(def.data), ...data },
    setData(patch) { Object.assign(this.data, patch); },
  };
}

let posts;
let confirmed;
let reads;
const respond = (request, data, statusCode = 200) =>
  request.success({ data: structuredClone(data), statusCode, header: { ETag: '"version"' } });
beforeEach(t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-22T14:00:00Z"));
  posts = [];
  reads = [];
  confirmed = false;
  setStorageAdapter(createMemoryStorage().adapter);
  saveSession({ user: { id: "a", email: "test@example.invalid" }, token: "unit", timezone: zone, serverUrl: "https://example.invalid" });
  globalThis.wx = {
    request(req) {
      if (req.method === "POST") {
        posts.push(req.data);
        return respond(req, { revision: posts.length });
      }
      reads.push(req);
      const url = new URL(req.url);
      if (url.pathname.endsWith("/projects")) return respond(req, { totalCount: 1, projects: [project] });
      if (url.pathname.endsWith("/projects/p")) return respond(req, { project, items });
      if (url.pathname.endsWith("/todos")) return respond(req, { view: url.searchParams.get("view"), items: [] });
      return respond(req, month);
    },
    showModal({ success }) { success({ confirm: confirmed }); },
    showToast() {}, pageScrollTo() {},
  };
});

describe("账单日历与收支列表", () => {
  it("uses Monday first, supports leap days, six rows and bounded navigation", () => {
    const feb = monthlyView(null, "2024-02", "2024-02-28", zone, "all", "");
    assert.equal(feb.offset, 4);
    assert.equal(feb.days.length, 29);
    assert.ok(feb.days.at(-1).future);
    const six = monthlyView(null, "2026-03", "2026-12-22", zone, "all", "");
    assert.equal(six.offset, 7);
    assert.equal(six.days.length, 31);
    assert.equal(stepMonth("2026-01", -1, "2026-12"), "2025-12");
    assert.equal(stepMonth("2025-12", 12, "2026-03"), "2026-03");
    assert.equal(stepMonth("0001-01", -1, "2026-03"), "0001-01");
  });

  it("uses server days across midnight, and filters both daily totals and rows", () => {
    assert.deepEqual(localParts(zone, stamp), { date: "2026-12-21", time: "23:30" });
    assert.equal(localParts("UTC+05:30", stamp).date, "2026-12-22");
    const selected = filter => monthlyView(month, month.month, "2026-12-22", zone, filter, "");
    const all = selected("all");
    assert.equal(all.days[20].value, "46.05");
    assert.equal(all.groups[0].name, "昨天");
    assert.equal(all.groups[0].total, "+¥8,553.95");
    assert.deepEqual(all.groups[0].rows.map(r => r.title), ["晚餐", "工资"]);
    assert.equal(selected("income").days[20].value, "+8600");
    assert.equal(selected("expense").groups[0].total, "−¥46.05");
    assert.equal(totals(month).sums[2].amount, "¥8,553.95");
    assert.equal(monthlyView(month, month.month, "2026-12-22", zone, "all", "2026-12-18").groups.length, 0);
  });

  it("builds twelve cells and filtered counts using only annual aggregates", () => {
    const months = [
      { month: 1, expenseCents: 100, incomeCents: 0, expenseCount: 1, incomeCount: 0 },
      { month: 11, expenseCents: 12050, incomeCents: 12345678901, expenseCount: 2, incomeCount: 4 },
    ];
    const year = filter => annualView({ months }, "2026", "2026-11-21", filter);
    assert.equal(year("all").months.length, 12);
    assert.ok(year("all").months[11].future);
    assert.ok(year("all").stacked);
    assert.deepEqual(year("all").summary.map(r => r.name), ["11月", "1月"]);
    assert.equal(year("income").summary.length, 1);
    assert.equal(year("income").months[10].income, "+1.2亿");
    assert.deepEqual(year("expense").summary[0].values.map(v => v.amount), ["2", "120.50"]);
  });

  it("keeps date selection and pre-fills income, then clears the filter on save", async () => {
    const p = page("ledger", { zone, month: month.month });
    await p.loadData();
    p.onChooseDay(event({ date: "2026-12-21" }));
    p.onFilter(event({ filter: "income" }));
    p.onOpenEditor(event());
    assert.equal(p.data.formDate, "2026-12-21");
    assert.equal(p.data.formKind, "income");
    p.setData({ formAmount: "12.34", formTime: "05:31" });
    await p.onSaveRecord();
    await tick();
    assert.equal(posts[0].changes.amountCents, 1234);
    assert.equal(posts[0].changes.occurredAt, timestamp(zone, "2026-12-21", "05:31"));
    assert.equal(p.data.filter, "all");
    assert.equal(p.data.selected, "");
    assert.equal(loadPendingOps().length, 0);
    p.onUnload();
  });

  it("edits only changed fields, preserves seconds and requires confirmation to delete", async () => {
    const p = page("ledger", { zone, month: month.month });
    await p.loadData();
    p.onOpenEditor(event({ id: "a" }));
    p.setData({ formAmount: "11.09" });
    await p.onSaveRecord();
    await tick();
    assert.deepEqual(posts[0].base, { amountCents: 4605 });
    assert.deepEqual(posts[0].changes, { amountCents: 1109 });
    p.onOpenEditor(event({ id: "a" }));
    await p.onDeleteRecord();
    assert.equal(posts.length, 1);
    confirmed = true;
    await p.onDeleteRecord();
    assert.equal(posts[1].action, "delete");
    assert.equal(posts[1].id, "a");
    p.onUnload();
  });

  it("discards a late monthly response when switching to a year", async () => {
    const p = page("ledger", { zone, month: month.month });
    wx.request = req => reads.push(req);
    const first = p.loadData();
    p.setData({ scope: "year" });
    const second = p.loadData();
    respond(reads[1], { mode: "year", year: 2026, months: [], expenseCents: 0, incomeCents: 0, balanceCents: 0 });
    await second;
    respond(reads[0], month);
    await first;
    assert.equal(p.data.calendar, null);
    assert.equal(p.data.annual.months.length, 12);
    assert.equal(p.data.sums[0].amount, "¥0.00");
    p.onUnload();
  });
});

describe("范围缓存和分页", () => {
  it("reads complete pages before filtering and never validates a list with only its first page", async () => {
    wx.request = req => {
      reads.push(req);
      const next = req.url.includes("cursor=1");
      respond(req, { ...month, records: [next ? expense : income], nextCursor: next ? null : 1 });
    };
    const { data } = await fetchLedgerMonth(month.month);
    assert.equal(data.records.length, 2);
    assert.equal(data._etag, undefined);
    assert.equal(reads[1].header["If-None-Match"], undefined);
    wx.request = req => respond(req, { ...month, records: [expense], nextCursor: 1 });
    await assert.rejects(fetchLedgerMonth(month.month), /stale_page/);
  });

  it("reuses a validator only when the matching snapshot is still available", async () => {
    const { data } = await fetchLedgerMonth(month.month);
    await fetchLedgerMonth(month.month, data);
    await fetchLedgerMonth(month.month);
    assert.deepEqual(reads.map(r => r.header["If-None-Match"]), [undefined, '"version"', undefined]);
    writeCache("ledger_year_2025", { old: true });
    writeCache("ledger_month_2025-11", month);
    writeCache("pending_ops", ["keep"]);
    replaceView("ledger_", "ledger_month_2026-12", data);
    assert.equal(readCache("ledger_month_2025-11"), null);
    assert.equal(readCache("ledger_year_2025"), null);
    assert.deepEqual(readCache("pending_ops"), ["keep"]);
  });

  it("paginates project summaries and items independently", async () => {
    wx.request = req => {
      const i = req.url.includes("cursor=1") ? 1 : 0;
      const page = req.url.includes("/projects/p") ? { project, items: [items[i]] }
        : { totalCount: 2, projects: [{ ...project, id: String(i) }] };
      respond(req, { ...page, nextCursor: i ? null : 1 });
    };
    assert.equal((await fetchProjects()).data.projects.length, 2);
    assert.equal((await fetchProjectDetail("p")).data.items.length, 2);
  });
});

describe("今日待办、计划与历史", () => {
  const today = "2026-12-21";
  const todo = { id: "t", title: "原文", completed: false, date: today, time: "10:30", remindAt: timestamp(zone, today, "10:30") };
  it("marks yesterday and history read-only, including the write path", () => {
    const data = { view: "today", items: [todo, { ...todo, id: "u", completed: true }] };
    const result = todoGroups(data, zone, today, { date: "2026-12-20", items: [{ ...todo, date: "2026-12-20" }] });
    assert.equal(result.progress, 50);
    assert.deepEqual(result.groups.map(g => g.name), ["待完成", "已完成", "昨日未完成"]);
    assert.ok(result.groups[2].rows[0].readOnly);
    const history = todoGroups({ view: "history", days: [{ date: today, todos: [todo] }] }, zone, today);
    assert.equal(todoEdit(history.groups[0].rows[0], today, zone, "新标题", today, ""), null);
    assert.equal(posts.length, 0);
  });
  it("sends the correct date base and moves or explicitly clears a reminder", () => {
    const move = todoEdit(todo, today, zone, todo.title, "2026-12-22", "10:30");
    assert.equal(move.base.date, null);
    assert.equal(move.entity, "todo");
    assert.equal(move.changes.remindAt, timestamp(zone, "2026-12-22", "10:30"));
    assert.deepEqual(todoEdit(todo, today, zone, todo.title, today, "").changes, { remindAt: null });
    const scheduled = todoEdit(null, today, zone, "新计划", "2026-12-23", "");
    assert.equal(scheduled.entity, "scheduledTodo");
    assert.equal(scheduled.changes.date, "2026-12-23");
  });
});

describe("项目及首页", () => {
  it("keeps status selection local until confirmed, then updates only that field", async () => {
    const p = page("projects", { selected: "p", statusFilter: "inProgress" });
    await p.loadData();
    p.openItem(event({ id: "x", mode: "status" }));
    p.close();
    assert.equal(posts.length, 0);
    p.openItem(event({ id: "x", mode: "status" }));
    p.onStatus(event({ status: "verify" }));
    await tick();
    assert.deepEqual(posts[0].changes, { status: "verify" });
    assert.equal(posts[0].projectId, "p");
    assert.equal(p.data.statusFilter, "all");
    p.onUnload();
  });
  it("uses the full project for progress and restricts offline edits to their parent", () => {
    const data = withPendingItems({ project, items }, [
      { entity: "projectItem", action: "update", id: "x", projectId: "p", changes: { status: "done" } },
      { entity: "projectItem", action: "delete", id: "y", projectId: "another" },
    ]);
    const view = projectDetailView(data, "todo");
    assert.equal(view.activeProject.progressPct, 100);
    assert.equal(view.activeProject.remainingCount, 0);
    assert.deepEqual(view.filterCounts, { all: 2, todo: 0, inProgress: 0, verify: 0, done: 2 });
    assert.equal(view.filteredItems.length, 0);
    assert.equal(items[0].status, "inProgress");
  });
  it("opens full item detail read-only and transitions into editing without premature writes", async () => {
    const p = page("projects", { selected: "p" });
    await p.loadData();
    assert.equal(p.data.selectedViewId, "proj-tab-0");
    assert.equal(p.data.projects[0].remainingCount, 1);
    assert.deepEqual(p.data.filterCounts, { all: 2, todo: 0, inProgress: 1, verify: 0, done: 1 });
    p.openItem(event({ id: "x", mode: "detail" }));
    assert.equal(p.data.sheet, "detail");
    assert.equal(p.data.detailStatusLabel, "进行中");
    assert.equal(p.data.title, "联调");
    assert.equal(p.data.note, "保留");
    assert.equal(posts.length, 0);
    p.editFromDetail();
    assert.equal(p.data.sheet, "item");
    assert.equal(p.data.editingItem.id, "x");
    p.onUnload();
  });
  it("defaults to the all-projects tab, aggregates items across projects, and creates items on the chosen project", async () => {
    const p2 = { id: "p2", name: "二号", description: "", totalCount: 1, doneCount: 0 };
    const item2 = { id: "z", projectId: "p2", title: "发布", status: "todo", note: "" };
    wx.request = req => {
      if (req.method === "POST") {
        posts.push(req.data);
        return respond(req, { revision: posts.length });
      }
      const url = new URL(req.url);
      if (url.pathname.endsWith("/projects")) return respond(req, { totalCount: 2, projects: [project, p2] });
      if (url.pathname.endsWith("/projects/p")) return respond(req, { project, items });
      if (url.pathname.endsWith("/projects/p2")) return respond(req, { project: p2, items: [item2] });
      return respond(req, month);
    };
    const p = page("projects");
    p.onLoad({});
    assert.equal(p.data.isAllSelected, true);
    assert.equal(p.data.selectedViewId, "proj-tab-all");
    await p.loadData();
    assert.equal(p.data.allRemainingCount, 2);
    assert.equal(p.data.progressDone, 1);
    assert.equal(p.data.progressTotal, 3);
    assert.equal(p.data.progressPct, 33);
    assert.deepEqual(p.data.filterCounts, { all: 3, todo: 1, inProgress: 1, verify: 0, done: 1 });
    assert.equal(p.data.filteredItems.find(i => i.id === "z").projectName, "二号");

    p.openItem(event({ id: "z", mode: "detail" }));
    assert.equal(p.data.detailProjectName, "二号");
    p.close();

    p.openItem(event());
    p.onSelectTargetProject(event({ id: "p2" }));
    p.setData({ title: "新事项", note: "" });
    await p.saveItem();
    assert.equal(posts[0].projectId, "p2");
    assert.equal(posts[0].changes.projectId, "p2");
    assert.equal(p.data.isAllSelected, true);
    p.onUnload();
  });
  it("computes home project board stats from server summary with safe legacy fallback", async () => {
    const p = page("home");
    wx.request = req => respond(req, {
      today: "2026-12-22", timezone: zone,
      projects: [project, { ...project, id: "p2", doneCount: 2, totalCount: 3 }],
      projectSummary: { projectCount: 5, inProgressCount: 3, doneCount: 7 },
      ledger: { month: "2026-12", monthExpenseCents: 0, monthIncomeCents: 0, todayExpenseCents: 0, last7Days: [] },
      todos: { completedCount: 0, totalCount: 0, openItems: [] },
    });
    await p.loadData();
    assert.deepEqual(p.data.projectStats, { projectCount: "5", inProgressCount: "3", doneCount: "7" });
    assert.equal(readCache("home_today").projectSummary, undefined);

    wx.request = req => respond(req, {
      today: "2026-12-22", timezone: zone, projects: [project],
      ledger: { month: "2026-12", monthExpenseCents: 0, monthIncomeCents: 0, todayExpenseCents: 0, last7Days: [] },
      todos: { completedCount: 0, totalCount: 0, openItems: [] },
    });
    await p.loadData();
    assert.deepEqual(p.data.projectStats, { projectCount: "1", inProgressCount: "—", doneCount: "1" });
    p.onUnload();
  });
  it("masks amounts without writing and opens the todo page instead of changing tasks", () => {
    const p = page("home");
    p.onMask();
    assert.ok(p.data.masked);
    let url;
    wx.navigateTo = options => { url = options.url; };
    p.onOpenTodos();
    assert.equal(url, "/pages/todos/index");
    assert.equal(posts.length, 0);
  });
});

const { pendingTasks, pendingMonth } = await import("../services/pendingView.ts");
const { pruneExpiredViews } = await import("../services/cache.ts");

describe("离线数据边界", () => {
  it("keeps only the current scopes when retiring old caches, preserving unsent operations", () => {
    const legacy = ["home_overview", "todos_history", "todos_yesterday-open", "projects_list",
      "ledger_year_2025", "ledger_month_2026-11", "todos_today", "home_today"];
    for (const key of legacy) writeCache(key, { today: "2026-12-21" });
    const current = ["project_recent", "todos_scheduled", "ledger_month_2026-12", "conflicts", "pending_ops"];
    for (const key of current) writeCache(key, { today: "2026-12-22" });
    pruneExpiredViews("2026-12-22");
    for (const key of legacy) assert.equal(readCache(key), null);
    for (const key of current) assert.ok(readCache(key));
  });

  it("recomputes pending daily totals without modifying the cached response", () => {
    const pending = [
      { entity: "ledgerRecord", id: "a", action: "update", changes: { amountCents: 1200 } },
      { entity: "ledgerRecord", id: "b", action: "delete" },
      { entity: "ledgerRecord", id: "c", action: "create", changes: { ...expense, amountCents: 199 } },
    ];
    const projected = pendingMonth(month, zone, pending);
    assert.equal(projected.balanceCents, -1399);
    const view = monthlyView(projected, month.month, "2026-12-22", zone, "all", "");
    assert.equal(view.days[20].value, "13.99");
    assert.equal(view.groups[0].rows.length, 2);
    assert.equal(month.records[1].amountCents, 4605);
    assert.equal(month.daily["2026-12-21"].expenseCents, 4605);
  });

  it("shows a pending reschedule only on its target day", () => {
    const today = "2026-12-22";
    const tasks = { view: "today", date: today, items: [{ id: "t", title: "示例", date: today, completed: false }] };
    const scheduled = { view: "scheduled", today, items: [] };
    const pending = [
      { entity: "todo", date: today, id: "t", action: "update", changes: { date: "2026-12-23" } },
      { entity: "todo", date: "2026-12-20", id: "u", action: "create", changes: { title: "旧任务" } },
    ];
    assert.equal(pendingTasks(tasks, scheduled, today, pending).items.length, 0);
    const rows = pendingTasks(scheduled, tasks, today, pending).items;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, "示例");
  });

  it("never persists the seven-day chart, other project previews or their validator", async () => {
    const p = page("home");
    wx.request = req => respond(req, {
      today: "2026-12-22", timezone: zone, projects: [project],
      ledger: { month: "2026-12", monthExpenseCents: 150, monthIncomeCents: 0, todayExpenseCents: 100,
        last7Days: [{ date: "2026-12-22", expenseCents: 100 }] },
      todos: { completedCount: 0, totalCount: 0, openItems: [] },
    });
    await p.loadData();
    assert.equal(p.data.bars.length, 1);
    assert.equal(p.data.projects.length, 1);
    assert.deepEqual(readCache("home_today").ledger.last7Days, []);
    assert.deepEqual(readCache("home_today").projects, []);
    assert.equal(readCache("home_today")._etag, undefined);
    p.onUnload();
  });
});

it("keeps the editor and input intact when local storage cannot accept the queued operation", async () => {
  const mem = createMemoryStorage();
  setStorageAdapter({
    ...mem.adapter,
    set(key, value) { if (!key.endsWith("pending_ops")) mem.adapter.set(key, value); },
  });
  const p = page("ledger", {
    zone, month: month.month, showEditor: true, formKind: "expense", formCategory: "餐饮",
    formAmount: "12.30", formDate: "2026-12-21", formTime: "12:00",
  });
  let message = "";
  wx.showToast = ({ title }) => { message = title; };
  await p.onSaveRecord();
  assert.match(message, /存储/);
  assert.ok(p.data.showEditor);
  assert.equal(p.data.formAmount, "12.30");
  assert.equal(posts.length, 0);
  p.onUnload();
});
