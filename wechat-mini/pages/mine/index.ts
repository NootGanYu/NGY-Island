import { logoutSession } from "../../services/api";
import { loadSession } from "../../services/cache";
import { loadConflicts } from "../../services/queue";
import {
  drainQueue,
  resolveConflict,
  subscribeSyncState,
} from "../../services/sync";
import type { ConflictItem, SyncBadgeState } from "../../services/types";

let unsubscribe: (() => void) | null = null;

Page({
  data: {
    email: "",
    serverUrl: "",
    timezone: "Asia/Shanghai",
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
      serverUrl: session.serverUrl,
      timezone: session.timezone,
      conflicts: loadConflicts(),
    });
    if (unsubscribe) unsubscribe();
    unsubscribe = subscribeSyncState((state) => {
      this.setData({
        syncBadge: state.badge,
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
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  },

  async onSyncNow() {
    await drainQueue();
    wx.showToast({ title: "已同步", icon: "success" });
  },

  onOpenConflicts() {
    if (this.data.conflictCount === 0) return;
    this.setData({ showConflicts: true, conflicts: loadConflicts() });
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
    wx.showModal({
      title: "退出登录",
      content: "将撤销当前小程序会话并清除本地所有缓存数据。",
      confirmText: "退出",
      success: async (res) => {
        if (!res.confirm) return;
        await logoutSession();
        wx.reLaunch({ url: "/pages/login/index" });
      },
    });
  },
});
