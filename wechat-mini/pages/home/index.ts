import { fetchHome } from "../../services/api";
import { loadSession, readCache, writeCache } from "../../services/cache";
import { todayIso } from "../../services/date";
import { formatCents } from "../../services/money";
import { loadConflicts } from "../../services/queue";
import {
  drainQueue,
  queueAndSync,
  resolveConflict,
  subscribeSyncState,
} from "../../services/sync";
import type {
  ConflictItem,
  HomeOverview,
  SyncBadgeState,
  TodoItem,
} from "../../services/types";

const HOME_CACHE = "home_overview";
let unsubscribe: (() => void) | null = null;

Page({
  data: {
    today: todayIso(),
    todayExpense: "0.00",
    monthExpense: "0.00",
    monthIncome: "0.00",
    todayTodos: [] as TodoItem[],
    openTodoCount: 0,
    yesterdayOpenCount: 0,
    scheduledCount: 0,
    projectCount: 0,
    openItemCount: 0,
    doneItemCount: 0,
    syncBadge: "synced" as SyncBadgeState,
    pendingCount: 0,
    conflictCount: 0,
    showConflicts: false,
    conflicts: [] as ConflictItem[],
  },

  applyOverview(overview: HomeOverview) {
    const todos = overview.todos?.openItems || [];
    const totalTodos = overview.todos?.totalCount || todos.length;
    const completedTodos = overview.todos?.completedCount || 0;
    const openTodoCount = Math.max(0, totalTodos - completedTodos);
    const projects = overview.projects || [];
    const doneItemCount = projects.reduce((sum, p) => sum + (p.doneCount || 0), 0);
    const totalItemCount = projects.reduce((sum, p) => sum + (p.totalCount || 0), 0);
    this.setData({
      today: overview.today || todayIso(),
      todayExpense: formatCents(overview.ledger?.todayExpenseCents || 0),
      monthExpense: formatCents(overview.ledger?.monthExpenseCents || 0),
      monthIncome: formatCents(overview.ledger?.monthIncomeCents || 0),
      todayTodos: todos,
      openTodoCount,
      projectCount: projects.length,
      openItemCount: Math.max(0, totalItemCount - doneItemCount),
      doneItemCount,
    });
  },

  async loadData() {
    const cached = readCache<HomeOverview>(HOME_CACHE);
    if (cached) this.applyOverview(cached);
    try {
      const res = await fetchHome();
      if (!res.notModified && res.data) {
        writeCache(HOME_CACHE, res.data);
        this.applyOverview(res.data);
      }
    } catch {
      // Offline or error: keep cached view.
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
        conflicts: loadConflicts(),
      });
    }, () => this.loadData());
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

  onTapBadge() {
    if (this.data.conflictCount > 0) {
      this.setData({ showConflicts: true, conflicts: loadConflicts() });
      return;
    }
    void drainQueue().then(() => this.loadData());
  },

  onCloseConflicts() {
    this.setData({ showConflicts: false });
  },

  async onResolveConflict(
    event: WechatMiniprogram.CustomEvent<{ item: ConflictItem; choice: "client" | "server" }>,
  ) {
    const { item, choice } = event.detail;
    await resolveConflict(item, choice);
    const next = loadConflicts();
    this.setData({ conflicts: next, showConflicts: next.length > 0 });
    await this.loadData();
  },

  async onToggleTodo(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const item = this.data.todayTodos.find((t) => t.id === id);
    if (!item) return;
    const nextCompleted = !item.completed;
    const updated = this.data.todayTodos.map((t) =>
      t.id === id ? { ...t, completed: nextCompleted } : t,
    );
    this.setData({
      todayTodos: updated,
      openTodoCount: updated.filter((t) => !t.completed).length,
    });
    await queueAndSync({
      entity: "todo",
      action: "update",
      id: item.id,
      date: this.data.today,
      base: { completed: item.completed },
      changes: { completed: nextCompleted },
      label: item.title,
    });
    void this.loadData();
  },

  onOpenLedger() {
    wx.navigateTo({ url: "/pages/ledger/index" });
  },

  onOpenTodos() {
    wx.navigateTo({ url: "/pages/todos/index" });
  },

  onOpenProjects() {
    wx.navigateTo({ url: "/pages/projects/index" });
  },
});
