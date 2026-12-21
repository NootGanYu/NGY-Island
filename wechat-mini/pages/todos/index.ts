import { fetchTodos } from "../../services/api";
import { loadSession, readCache, writeCache } from "../../services/cache";
import { formatIsoDate, generateClientId, todayIso } from "../../services/date";
import { drainQueue, queueAndSync, subscribeSyncState } from "../../services/sync";
import type {
  ScheduledTodo,
  SyncBadgeState,
  TodoItem,
  TodosResponse,
} from "../../services/types";

type TodoView = "today" | "scheduled" | "yesterday-open" | "history";
type HistoryDay = { date: string; todos: TodoItem[] };

let unsubscribe: (() => void) | null = null;

function tomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatIsoDate(d);
}

function isValidYmd(raw: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw);
}

Page({
  data: {
    view: "today" as TodoView,
    today: todayIso(),
    todayItems: [] as TodoItem[],
    scheduledItems: [] as ScheduledTodo[],
    yesterdayItems: [] as TodoItem[],
    historyDays: [] as HistoryDay[],
    historyNextCursor: null as number | null,
    loadingMore: false,
    syncBadge: "synced" as SyncBadgeState,
    pendingCount: 0,
    conflictCount: 0,
    showEditor: false,
    editorMode: "today" as "today" | "scheduled",
    editingId: "",
    editingTodo: null as TodoItem | null,
    editingScheduled: null as ScheduledTodo | null,
    formTitle: "",
    formDate: "",
  },

  applyResponse(view: TodoView, res: TodosResponse, append = false) {
    if (view === "today") {
      this.setData({
        today: res.date || this.data.today,
        todayItems: (res.items || []) as TodoItem[],
      });
    } else if (view === "scheduled") {
      this.setData({
        today: res.today || this.data.today,
        scheduledItems: (res.items || []) as ScheduledTodo[],
      });
    } else if (view === "yesterday-open") {
      this.setData({
        yesterdayItems: (res.items || []) as TodoItem[],
      });
    } else if (view === "history") {
      const incoming = res.days || [];
      this.setData({
        historyDays: append ? [...this.data.historyDays, ...incoming] : incoming,
        historyNextCursor: res.nextCursor ?? null,
      });
    }
  },

  async loadData(targetView?: TodoView) {
    const view = targetView || this.data.view;
    const cacheName = `todos_${view}`;
    const cached = readCache<TodosResponse>(cacheName);
    if (cached) this.applyResponse(view, cached, false);
    try {
      const res = await fetchTodos(view);
      if (!res.notModified && res.data) {
        writeCache(cacheName, res.data);
        this.applyResponse(view, res.data, false);
      }
    } catch {
      // Offline: keep cached view.
    }
  },

  onShow() {
    if (!loadSession()) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    if (unsubscribe) unsubscribe();
    unsubscribe = subscribeSyncState((state) => {
      this.setData({
        syncBadge: state.badge,
        pendingCount: state.pendingCount,
        conflictCount: state.conflictCount,
      });
    }, async () => {
      if (!this.data.showEditor) await this.loadData();
    });
    void this.loadData();
  },

  onUnload() {
    this.onHide();
  },

  onHide() {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  },

  async onPullDownRefresh() {
    await drainQueue();
    await this.loadData();
    wx.stopPullDownRefresh();
  },

  onManualSync() {
    void drainQueue().then(() => this.loadData());
  },

  onSwitchView(event: WechatMiniprogram.CustomEvent) {
    const nextView = event.currentTarget.dataset.view as TodoView;
    if (!nextView || nextView === this.data.view) return;
    this.setData({ view: nextView });
    void this.loadData(nextView);
  },

  async onLoadMoreHistory() {
    if (this.data.loadingMore || this.data.historyNextCursor === null) return;
    this.setData({ loadingMore: true });
    try {
      const res = await fetchTodos("history", this.data.historyNextCursor);
      if (res.data) this.applyResponse("history", res.data, true);
    } catch {
      wx.showToast({ title: "加载失败，请稍后重试", icon: "none" });
    } finally {
      this.setData({ loadingMore: false });
    }
  },

  async onToggleToday(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const item = this.data.todayItems.find((t) => t.id === id);
    if (!item) return;
    const nextCompleted = !item.completed;
    const updated = this.data.todayItems.map((t) =>
      t.id === id ? { ...t, completed: nextCompleted } : t,
    );
    this.setData({ todayItems: updated });
    await queueAndSync({
      entity: "todo",
      action: "update",
      id: item.id,
      date: this.data.today,
      base: { completed: item.completed },
      changes: { completed: nextCompleted },
      label: item.title,
    });
    void this.loadData("today");
  },

  async onCarryOver(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const item = this.data.yesterdayItems.find((t) => t.id === id);
    if (!item) return;
    const newId = generateClientId("todo");
    await queueAndSync({
      entity: "todo",
      action: "create",
      id: newId,
      date: this.data.today,
      changes: { title: item.title },
      label: item.title,
    });
    wx.showToast({ title: "已复制到今日待办", icon: "success" });
  },

  noop() {
    // Prevent mask tap propagation.
  },

  onOpenCreateToday() {
    this.setData({
      showEditor: true,
      editorMode: "today",
      editingId: "",
      editingTodo: null,
      editingScheduled: null,
      formTitle: "",
      formDate: "",
    });
  },

  onOpenCreateScheduled() {
    this.setData({
      showEditor: true,
      editorMode: "scheduled",
      editingId: "",
      editingTodo: null,
      editingScheduled: null,
      formTitle: "",
      formDate: tomorrowIso(),
    });
  },

  onOpenEditToday(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const item = this.data.todayItems.find((t) => t.id === id);
    if (!item) return;
    this.setData({
      showEditor: true,
      editorMode: "today",
      editingId: item.id,
      editingTodo: item,
      editingScheduled: null,
      formTitle: item.title,
      formDate: this.data.today,
    });
  },

  onOpenEditScheduled(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const item = this.data.scheduledItems.find((t) => t.id === id);
    if (!item) return;
    this.setData({
      showEditor: true,
      editorMode: "scheduled",
      editingId: item.id,
      editingTodo: null,
      editingScheduled: item,
      formTitle: item.title,
      formDate: item.date,
    });
  },

  onCloseEditor() {
    this.setData({ showEditor: false });
  },

  onFormTitle(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ formTitle: event.detail.value });
  },

  onFormDate(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ formDate: event.detail.value });
  },

  async onSaveTodo() {
    const title = this.data.formTitle.trim();
    if (!title) {
      wx.showToast({ title: "请输入待办内容", icon: "none" });
      return;
    }
    const rawDate = this.data.formDate.trim();
    if (rawDate && !isValidYmd(rawDate)) {
      wx.showToast({ title: "日期格式需为 YYYY-MM-DD", icon: "none" });
      return;
    }
    if (rawDate && rawDate < this.data.today) {
      wx.showToast({ title: "不能设置为过去日期", icon: "none" });
      return;
    }

    if (this.data.editingTodo) {
      const prev = this.data.editingTodo;
      const base: Record<string, unknown> = {};
      const changes: Record<string, unknown> = {};
      if (prev.title !== title) {
        base.title = prev.title;
        changes.title = title;
      }
      if (rawDate && rawDate > this.data.today) {
        changes.date = rawDate;
      }
      if (Object.keys(changes).length > 0) {
        await queueAndSync({
          entity: "todo",
          action: "update",
          id: prev.id,
          date: this.data.today,
          base,
          changes,
          label: title,
        });
      }
    } else if (this.data.editingScheduled) {
      const prev = this.data.editingScheduled;
      const targetDate = rawDate || prev.date;
      const base: Record<string, unknown> = {};
      const changes: Record<string, unknown> = {};
      if (prev.title !== title) {
        base.title = prev.title;
        changes.title = title;
      }
      if (prev.date !== targetDate) {
        base.date = prev.date;
        changes.date = targetDate;
      }
      if (Object.keys(changes).length > 0) {
        await queueAndSync({
          entity: "scheduledTodo",
          action: "update",
          id: prev.id,
          base,
          changes,
          label: title,
        });
      }
    } else if (this.data.editorMode === "scheduled" || (rawDate && rawDate > this.data.today)) {
      const targetDate = rawDate || tomorrowIso();
      if (targetDate <= this.data.today) {
        wx.showToast({ title: "计划待办需选择未来日期", icon: "none" });
        return;
      }
      await queueAndSync({
        entity: "scheduledTodo",
        action: "create",
        id: generateClientId("sched"),
        changes: { title, date: targetDate },
        label: title,
      });
    } else {
      await queueAndSync({
        entity: "todo",
        action: "create",
        id: generateClientId("todo"),
        date: this.data.today,
        changes: { title },
        label: title,
      });
    }

    this.setData({ showEditor: false });
    await this.loadData();
  },

  async onDeleteTodo() {
    if (this.data.editingTodo) {
      const prev = this.data.editingTodo;
      await queueAndSync({
        entity: "todo",
        action: "delete",
        id: prev.id,
        date: this.data.today,
        label: prev.title,
      });
    } else if (this.data.editingScheduled) {
      const prev = this.data.editingScheduled;
      await queueAndSync({
        entity: "scheduledTodo",
        action: "delete",
        id: prev.id,
        label: prev.title,
      });
    }
    this.setData({ showEditor: false });
    await this.loadData();
  },
});
