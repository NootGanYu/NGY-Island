import { fetchTodos } from "../../services/api";
import { loadSession, readCache, writeCache } from "../../services/cache";
import { localParts } from "../../services/date";
import { confirmDelete, type Input, type Tap } from "../../services/editor";
import { pendingTasks } from "../../services/pendingView";
import { loadPendingOps } from "../../services/queue";
import { drainQueue, queueAndSync, reportRefresh, subscribeSyncState } from "../../services/sync";
import type { MobileOperation, SyncBadgeState, TodosResponse } from "../../services/types";
import { tabs, todoEdit, todoGroups, type Group, type Row, type View } from "./model";

let unsubscribe: (() => void) | null = null;
let version = 0;

Page({
  data: {
    tabs, view: "today" as View, zone: "", today: "", dateLabel: "",
    groups: [] as Group[], total: 0, done: 0, progress: 0, next: null as number | null,
    loading: true, error: "", busy: false,
    syncBadge: "synced" as SyncBadgeState, pendingCount: 0, conflictCount: 0,
    showEditor: false, editing: null as Row | null, formTitle: "", formDate: "", formTime: "",
  },

  onShow() {
    const session = loadSession();
    if (!session) return wx.reLaunch({ url: "/pages/login/index" });
    this.setData({ zone: session.timezone });
    unsubscribe?.();
    unsubscribe = subscribeSyncState(({ badge, pendingCount, conflictCount }) => {
      this.setData({ syncBadge: badge, pendingCount, conflictCount });
    }, async () => {
      const { busy, showEditor, view, groups, today, zone } = this.data;
      if (busy || showEditor) return;
      if (view === "history" && groups.length && today === localParts(zone).date) return;
      await this.loadData();
    });
    void this.loadData();
  },

  onHide() {
    ++version;
    unsubscribe?.();
    unsubscribe = null;
  },
  onUnload() { this.onHide(); },

  async onPullDownRefresh() {
    try {
      await drainQueue();
      await this.loadData();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  visibleTasks(data: TodosResponse, today: string) {
    if (!this.data.pendingCount || data.view === "history") return data;
    const other = readCache<TodosResponse>(data.view === "today" ? "todos_scheduled" : "todos_today");
    return pendingTasks(data, other, today, loadPendingOps());
  },

  async loadData() {
    const request = ++version;
    const { view, zone } = this.data;
    const today = localParts(zone).date;
    const key = "todos_" + view;
    const cached = view !== "history" ? readCache<TodosResponse>(key) : null;
    const saved = (cached?.date ?? cached?.today) === today ? cached : null;
    const clear = this.data.today !== today || !this.data.groups.length;
    if (clear) {
      this.setData({
        ...todoGroups(this.visibleTasks(saved || { view, today }, today), zone, today), loading: !saved, error: "",
      });
    }
    try {
      const [current, yesterday] = await Promise.all([
        fetchTodos(view, undefined, saved ?? undefined),
        view === "today" ? fetchTodos("yesterday-open").catch(() => null) : null,
      ]);
      if (request !== version) return;
      const data = current.data || saved;
      if (!data) throw new Error("missing_view");
      if (current.data && view !== "history") writeCache(key, data);
      const date = data.date || data.today || today;
      this.setData({
        ...todoGroups(this.visibleTasks(data, date), zone, date, yesterday?.data || undefined),
        loading: false, error: view === "today" && !yesterday ? "昨日待办加载失败，点此重试" : "",
      });
      reportRefresh(true);
    } catch {
      if (request !== version) return;
      this.setData({ loading: false, error: saved ? "更新失败，显示上次待办" : "待办加载失败，点此重试" });
      reportRefresh(false);
    }
  },

  onSwitchView(event: Tap) {
    const view = event.currentTarget.dataset.view as View;
    if (!view || view === this.data.view || this.data.busy) return;
    this.setData({ view, groups: [], next: null });
    void this.loadData();
  },

  async onMore() {
    const { view, next, zone, today, groups, busy } = this.data;
    if (busy || view !== "history" || next == null) return;
    const request = ++version;
    this.setData({ busy: true });
    try {
      const { data } = await fetchTodos("history", next);
      if (!data || request !== version) return;
      const more = todoGroups(data, zone, today);
      this.setData({ groups: groups.concat(more.groups), next: more.next });
    } catch {
      wx.showToast({ title: "历史加载失败，请重试", icon: "none" });
    } finally {
      this.setData({ busy: false });
    }
  },

  item(event: Tap) {
    const { group, index } = event.currentTarget.dataset;
    return this.data.groups[Number(group)]?.rows[Number(index)];
  },

  async submit(op: Omit<MobileOperation, "operationId" | "createdAt">, view: View) {
    if (this.data.busy) return;
    if (this.data.today !== localParts(this.data.zone).date) {
      this.onClose();
      wx.showToast({ title: "日期已变化，请重新确认", icon: "none" });
      return this.loadData();
    }
    this.setData({ busy: true });
    try {
      if (!await queueAndSync(op)) return;
      this.setData({ showEditor: false, editing: null, view, groups: [] });
      await this.loadData();
    } finally {
      this.setData({ busy: false });
    }
  },

  onToggle(event: Tap) {
    const item = this.item(event);
    if (!item || item.readOnly || item.date !== this.data.today || this.data.view !== "today") return;
    void this.submit({
      entity: "todo", action: "update", id: item.id, date: item.date, label: item.title,
      base: { completed: item.completed }, changes: { completed: !item.completed },
    }, "today");
  },

  onSyncDetails() { wx.switchTab({ url: "/pages/mine/index" }); },
  noop() {},
  onOpen(event: Tap) {
    if (this.data.busy) return;
    const editing = this.item(event) || null;
    const { today, view } = this.data;
    const tomorrow = new Date(Date.parse(today + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
    this.setData({
      showEditor: true, editing, formTitle: editing?.title || "",
      formDate: editing?.date || (view === "scheduled" ? tomorrow : today), formTime: editing?.time || "",
    });
  },
  onClose() { if (!this.data.busy) this.setData({ showEditor: false, editing: null }); },
  onTitle(event: Input) { this.setData({ formTitle: event.detail.value }); },
  onDate(event: Input) { this.setData({ formDate: event.detail.value }); },
  onTime(event: Input) { this.setData({ formTime: event.detail.value }); },
  onClearTime() { this.setData({ formTime: "" }); },

  onSave() {
    const { editing, today, zone, formTitle, formDate, formTime } = this.data;
    if (!formTitle.trim()) return wx.showToast({ title: "请输入待办内容", icon: "none" });
    if (editing?.completed && formDate > today) {
      return wx.showToast({ title: "请先取消完成，再安排到未来", icon: "none" });
    }
    const op = todoEdit(editing, today, zone, formTitle, formDate, formTime);
    if (!op) return this.onClose();
    void this.submit(op, formDate === today ? "today" : "scheduled");
  },

  async onDelete() {
    const { editing, today, view, busy } = this.data;
    if (!editing || editing.readOnly || busy || editing.date < today) return;
    if (!await confirmDelete("删除待办", editing.title)) return;
    await this.submit({
      entity: editing.date === today ? "todo" : "scheduledTodo", action: "delete",
      id: editing.id, date: editing.date === today ? today : undefined, label: editing.title,
    }, view);
  },
});
