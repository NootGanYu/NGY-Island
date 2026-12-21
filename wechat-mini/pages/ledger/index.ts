import { fetchLedgerMonth, fetchLedgerYear } from "../../services/api";
import { loadSession, readCache, writeCache } from "../../services/cache";
import {
  currentMonthIso,
  currentYearStr,
  formatMonthDay,
  formatTimeHm,
  generateClientId,
  shiftMonth,
  shiftYear,
} from "../../services/date";
import { formatCents, formatSignedCents, yuanInputToCents } from "../../services/money";
import { drainQueue, queueAndSync, subscribeSyncState } from "../../services/sync";
import type { LedgerRecord, LedgerResponse, SyncBadgeState } from "../../services/types";

type DisplayRecord = LedgerRecord & { timeText: string; amountText: string };
type DisplayMonth = { month: string; expenseText: string; incomeText: string; count: number };

const DEFAULT_EXPENSE_CATS = ["餐饮", "交通", "购物", "日用", "娱乐", "其他"];
const DEFAULT_INCOME_CATS = ["工资", "奖金", "副业", "其他"];
let unsubscribe: (() => void) | null = null;

Page({
  data: {
    scope: "month" as "month" | "year",
    month: currentMonthIso(),
    year: currentYearStr(),
    periodLabel: currentMonthIso(),
    expenseText: "0.00",
    incomeText: "0.00",
    netText: "0.00",
    records: [] as DisplayRecord[],
    months: [] as DisplayMonth[],
    expenseCategories: DEFAULT_EXPENSE_CATS,
    incomeCategories: DEFAULT_INCOME_CATS,
    activeCategories: DEFAULT_EXPENSE_CATS,
    syncBadge: "synced" as SyncBadgeState,
    pendingCount: 0,
    conflictCount: 0,
    showEditor: false,
    editingId: "",
    editingRecord: null as LedgerRecord | null,
    formKind: "expense" as "expense" | "income",
    formAmount: "",
    formCategory: "餐饮",
    formNote: "",
  },

  applyResponse(res: LedgerResponse) {
    const expCats = res.categories?.expense?.length ? res.categories.expense : DEFAULT_EXPENSE_CATS;
    const incCats = res.categories?.income?.length ? res.categories.income : DEFAULT_INCOME_CATS;
    const records: DisplayRecord[] = (res.records || []).map((r) => ({
      ...r,
      timeText: `${formatMonthDay(r.occurredAt)} ${formatTimeHm(r.occurredAt)}`,
      amountText: formatSignedCents(r.kind, r.amountCents),
    }));
    const yearStr = String(res.year || this.data.year);
    const months: DisplayMonth[] = (res.months || []).map((m) => ({
      month: `${yearStr}-${String(m.month).padStart(2, "0")}`,
      expenseText: formatCents(m.expenseCents),
      incomeText: formatCents(m.incomeCents),
      count: (m.expenseCount || 0) + (m.incomeCount || 0),
    }));
    this.setData({
      expenseText: formatCents(res.expenseCents || 0),
      incomeText: formatCents(res.incomeCents || 0),
      netText: formatCents((res.incomeCents || 0) - (res.expenseCents || 0)),
      records,
      months,
      expenseCategories: expCats,
      incomeCategories: incCats,
      activeCategories: this.data.formKind === "income" ? incCats : expCats,
    });
  },

  async loadData() {
    const { scope, month, year } = this.data;
    const periodLabel = scope === "month" ? month : `${year}年`;
    this.setData({ periodLabel });
    const cacheName = `ledger_${scope}_${scope === "month" ? month : year}`;
    const cached = readCache<LedgerResponse>(cacheName);
    if (cached) this.applyResponse(cached);
    try {
      const res = scope === "month" ? await fetchLedgerMonth(month) : await fetchLedgerYear(year);
      if (!res.notModified && res.data) {
        writeCache(cacheName, res.data);
        this.applyResponse(res.data);
      }
    } catch {
      // Offline: keep cached data.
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

  onSwitchScope(event: WechatMiniprogram.CustomEvent) {
    const scope = event.currentTarget.dataset.scope as "month" | "year";
    if (!scope || scope === this.data.scope) return;
    this.setData({ scope });
    void this.loadData();
  },

  onPrevPeriod() {
    if (this.data.scope === "month") {
      this.setData({ month: shiftMonth(this.data.month, -1) });
    } else {
      this.setData({ year: shiftYear(this.data.year, -1) });
    }
    void this.loadData();
  },

  onNextPeriod() {
    if (this.data.scope === "month") {
      this.setData({ month: shiftMonth(this.data.month, 1) });
    } else {
      this.setData({ year: shiftYear(this.data.year, 1) });
    }
    void this.loadData();
  },

  onJumpMonth(event: WechatMiniprogram.CustomEvent) {
    const month = event.currentTarget.dataset.month;
    if (!month) return;
    this.setData({ scope: "month", month });
    void this.loadData();
  },

  noop() {
    // Prevent modal close.
  },

  onOpenCreate() {
    const cats = this.data.expenseCategories;
    this.setData({
      showEditor: true,
      editingId: "",
      editingRecord: null,
      formKind: "expense",
      formAmount: "",
      formCategory: cats[0] || "餐饮",
      formNote: "",
      activeCategories: cats,
    });
  },

  onOpenEdit(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const record = this.data.records.find((r) => r.id === id);
    if (!record) return;
    const cats = record.kind === "income" ? this.data.incomeCategories : this.data.expenseCategories;
    this.setData({
      showEditor: true,
      editingId: record.id,
      editingRecord: record,
      formKind: record.kind,
      formAmount: formatCents(record.amountCents),
      formCategory: record.category,
      formNote: record.note,
      activeCategories: cats,
    });
  },

  onCloseEditor() {
    this.setData({ showEditor: false });
  },

  onFormKind(event: WechatMiniprogram.CustomEvent) {
    const kind = event.currentTarget.dataset.kind as "expense" | "income";
    const cats = kind === "income" ? this.data.incomeCategories : this.data.expenseCategories;
    this.setData({
      formKind: kind,
      activeCategories: cats,
      formCategory: cats[0] || "其他",
    });
  },

  onFormAmount(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ formAmount: event.detail.value });
  },

  onFormCategory(event: WechatMiniprogram.CustomEvent) {
    const category = event.currentTarget.dataset.category;
    if (category) this.setData({ formCategory: category });
  },

  onFormNote(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ formNote: event.detail.value });
  },

  async onSaveRecord() {
    const amountCents = yuanInputToCents(this.data.formAmount);
    if (amountCents === null) {
      wx.showToast({ title: "请输入正确金额", icon: "none" });
      return;
    }
    const now = Date.now();
    const editing = this.data.editingRecord;
    if (editing) {
      const changes: Record<string, unknown> = {};
      const base: Record<string, unknown> = {};
      if (editing.kind !== this.data.formKind) {
        base.kind = editing.kind;
        changes.kind = this.data.formKind;
      }
      if (editing.amountCents !== amountCents) {
        base.amountCents = editing.amountCents;
        changes.amountCents = amountCents;
      }
      if (editing.category !== this.data.formCategory) {
        base.category = editing.category;
        changes.category = this.data.formCategory;
      }
      if (editing.note !== this.data.formNote) {
        base.note = editing.note;
        changes.note = this.data.formNote;
      }
      if (Object.keys(changes).length > 0) {
        await queueAndSync({
          entity: "ledgerRecord",
          action: "update",
          id: editing.id,
          base,
          changes,
          label: `${this.data.formCategory} ${this.data.formNote}`.trim(),
        });
      }
    } else {
      const id = generateClientId("bk");
      await queueAndSync({
        entity: "ledgerRecord",
        action: "create",
        id,
        changes: {
          kind: this.data.formKind,
          amountCents,
          category: this.data.formCategory,
          note: this.data.formNote.trim(),
          occurredAt: now,
        },
        label: `${this.data.formCategory} ${this.data.formNote}`.trim(),
      });
    }
    this.setData({ showEditor: false });
    await this.loadData();
  },

  async onDeleteRecord() {
    const editing = this.data.editingRecord;
    if (!editing) return;
    await queueAndSync({
      entity: "ledgerRecord",
      action: "delete",
      id: editing.id,
      label: editing.note || editing.category,
    });
    this.setData({ showEditor: false });
    await this.loadData();
  },
});
