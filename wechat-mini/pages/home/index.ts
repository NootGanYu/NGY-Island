import { fetchHome } from "../../services/api";
import { loadSession, pruneExpiredViews, readCache, writeCache } from "../../services/cache";
import { localParts, longDate } from "../../services/date";
import { headerAt, headerNav, watchHeader } from "../../services/header";
import { displayMoney } from "../../services/money";
import { toDisplayProject, type DisplayProject } from "../projects/display";
import { loadConflicts } from "../../services/queue";
import {
  drainQueue,
  reportRefresh,
  resolveConflict,
  subscribeSyncState,
} from "../../services/sync";
import type {
  ConflictItem,
  HomeOverview,
  ProjectDetailResponse,
  SyncBadgeState,
} from "../../services/types";

let version = 0;
let overview: HomeOverview | null = null;
const HOME_CACHE = "home_today";
let stopHeader: (() => void) | null = null;
let unsubscribe: (() => void) | null = null;

Page({
  data: {
    header: headerAt(), date: "", nav: { top: 44, height: 32 },
    masked: false, error: "", ready: false,
    todayExpense: "", monthExpense: "", monthIncome: "",
    bars: [] as { date: string; height: number }[],
    todayTodos: [] as { id: string; title: string; time: string }[],
    completed: 0, total: 0, projectCount: 0, projects: [] as DisplayProject[],
    projectStats: { projectCount: "—", inProgressCount: "—", doneCount: "—" },
    syncBadge: "synced" as SyncBadgeState,
    pendingCount: 0,
    conflictCount: 0,
    showConflicts: false,
    conflicts: [] as ConflictItem[],
  },

  applyOverview({ today, timezone, ledger, todos, projects, projectSummary }: HomeOverview) {
    const max = Math.max(1, ...ledger.last7Days.map(day => day.expenseCents));
    const projectStats = projectSummary
      ? {
          projectCount: String(projectSummary.projectCount),
          inProgressCount: String(projectSummary.inProgressCount),
          doneCount: String(projectSummary.doneCount),
        }
      : projects.length
        ? {
            projectCount: String(projects.length),
            inProgressCount: "—",
            doneCount: String(projects.reduce((sum, item) => sum + item.doneCount, 0)),
          }
        : { projectCount: "—", inProgressCount: "—", doneCount: "—" };
    this.setData({
      ready: true, date: longDate(today),
      todayExpense: displayMoney(ledger.todayExpenseCents, "¥"),
      monthExpense: displayMoney(ledger.monthExpenseCents),
      monthIncome: displayMoney(ledger.monthIncomeCents, "¥"),
      bars: ledger.last7Days.map(day => ({ date: day.date, height: Math.round(day.expenseCents / max * 100) })),
      todayTodos: todos.openItems.slice(0, 3).map(t => ({
        id: t.id, title: t.title, time: t.remindAt ? localParts(timezone, t.remindAt).time : "",
      })),
      completed: todos.completedCount, total: todos.totalCount, projectCount: projects.length,
      projects: projects.slice(0, 2).map(toDisplayProject),
      projectStats,
    });
  },

  async loadData() {
    const request = ++version;
    const session = loadSession();
    if (!session) return;
    const today = localParts(session.timezone).date;
    const cached = readCache<HomeOverview>(HOME_CACHE);
    const recent = readCache<ProjectDetailResponse>("project_recent");
    const backup = cached?.today === today
      ? { ...cached, projects: recent ? [recent.project] : [] } : null;
    if (backup && !this.data.ready) this.applyOverview(backup);
    try {
      const res = await fetchHome(overview ?? undefined);
      if (request !== version) return;
      if (res.data) {
        overview = res.data;
        // Cross-month trends, project previews and their ETag only live in the open view.
        const { today, timezone, ledger, todos } = overview;
        writeCache(HOME_CACHE, { today, timezone, ledger: { ...ledger, last7Days: [] }, todos, projects: [] });
      }
      if (overview) this.applyOverview(overview);
      this.setData({ error: "" });
      reportRefresh(true);
    } catch {
      if (request !== version) return;
      if (backup) this.applyOverview(backup);
      this.setData({ ready: !!backup, error: backup ? "显示已缓存的概览，点此重试" : "加载失败，点此重试" });
      reportRefresh(false);
    }
  },

  onShow() {
    const session = loadSession();
    if (!session) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    pruneExpiredViews(localParts(session.timezone).date);
    this.setData({ nav: headerNav() });
    stopHeader?.();
    stopHeader = watchHeader(header => this.setData({ header }));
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
    stopHeader?.();
    stopHeader = null;
    ++version;
    overview = null;
    this.setData({ bars: [], projects: [], ready: false });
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
    wx.switchTab({ url: "/pages/mine/index" });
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

  onMask() {
    this.setData({ masked: !this.data.masked });
  },

  onOpenLedger() {
    wx.navigateTo({ url: "/pages/ledger/index" });
  },

  onOpenTodos() {
    wx.navigateTo({ url: "/pages/todos/index" });
  },

  onOpenProjects(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: "/pages/projects/index" + (id ? "?id=" + encodeURIComponent(id) : "") });
  },
});
