import { fetchHome, logoutSession } from "../../services/api";
import { headerAt, headerNav, watchHeader } from "../../services/header";
import { localParts } from "../../services/date";
import { loadSession } from "../../services/cache";
import { loadConflicts } from "../../services/queue";
import {
  drainQueue,
  resolveConflict,
  reportRefresh,
  getSyncState,
  subscribeSyncState,
} from "../../services/sync";
import type { ConflictItem, SyncBadgeState } from "../../services/types";

const labels = { synced: "已同步", syncing: "同步中", offline: "离线", pending: "待同步", conflict: "有冲突" };
let stopHeader: (() => void) | null = null;
let unsubscribe: (() => void) | null = null;

Page({
  data: {
    email: "",
    header: headerAt(), nav: { top: 44, height: 32 },
    sheet: "", lastSync: "", label: "", refreshing: false,
    syncBadge: "synced" as SyncBadgeState,
    pendingCount: 0,
    conflictCount: 0,
    showConflicts: false,
    conflicts: [] as ConflictItem[],
  },

  onShow() {
    const session = loadSession();
    if (!session) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    this.setData({
      email: session.user.email,
      nav: headerNav(),
      conflicts: loadConflicts(),
    });
    stopHeader?.();
    stopHeader = watchHeader(header => this.setData({ header }));
    if (unsubscribe) unsubscribe();
    unsubscribe = subscribeSyncState((state) => {
      this.setData({
        syncBadge: state.badge, label: labels[state.badge],
        lastSync: state.lastSyncedAt ? localParts(session.timezone, state.lastSyncedAt).time : "暂无记录",
        pendingCount: state.pendingCount,
        conflictCount: state.conflictCount,
        conflicts: loadConflicts(),
      });
    });
  },

  onUnload() {
    this.onHide();
  },

  onHide() {
    stopHeader?.();
    stopHeader = null;
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  },

  noop() {},
  onStatus() { this.setData({ sheet: "status" }); },
  onScope() { this.setData({ sheet: "scope" }); },
  onClose() { this.setData({ sheet: "" }); },

  async onSyncNow() {
    if (this.data.refreshing) return;
    this.setData({ refreshing: true });
    try {
      await drainQueue();
      await fetchHome();
      reportRefresh(true);
      const state = getSyncState();
      wx.showToast({ title: labels[state.badge], icon: "none" });
    } catch {
      reportRefresh(false);
      wx.showToast({ title: "同步失败，请稍后重试", icon: "none" });
    } finally {
      this.setData({ refreshing: false });
    }
  },

  onOpenConflicts() {
    if (this.data.conflictCount === 0) return;
    this.setData({ sheet: "", showConflicts: true, conflicts: loadConflicts() });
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
  },

  onLogout() {
    const { pendingCount, conflictCount, badge } = getSyncState();
    if (badge === "syncing" || this.data.refreshing) return this.onStatus();
    if (pendingCount || conflictCount) {
      this.setData({ sheet: "logout" });
      return;
    }
    this.confirmLogout();
  },

  confirmLogout() {
    const { pendingCount, conflictCount, badge } = getSyncState();
    if (badge === "syncing") return this.onStatus();
    const discard = pendingCount > 0 || conflictCount > 0;
    wx.showModal({
      title: "退出登录",
      content: discard ? "尚未上传的修改和本地冲突会被清除，无法恢复。" : "退出后将清除本机缓存，云端记录会保留。",
      confirmText: discard ? "放弃并退出" : "退出",
      success: async (res) => {
        if (!res.confirm) return;
        const current = getSyncState();
        if (current.badge === "syncing" || current.pendingCount !== pendingCount || current.conflictCount !== conflictCount) {
          return this.onStatus();
        }
        await logoutSession();
        wx.reLaunch({ url: "/pages/login/index" });
      },
    });
  },
});
