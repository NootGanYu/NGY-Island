import { fetchLedgerMonth, fetchLedgerYear } from "../../services/api";
import { loadSession, readCache, replaceView } from "../../services/cache";
import { dayLabel, generateClientId, localParts, timestamp } from "../../services/date";
import { confirmDelete, edits, type Input, type Tap } from "../../services/editor";
import { formatCents, yuanInputToCents } from "../../services/money";
import { pendingMonth } from "../../services/pendingView";
import { loadPendingOps } from "../../services/queue";
import { drainQueue, queueAndSync, reportRefresh, subscribeSyncState } from "../../services/sync";
import type { LedgerRecord, LedgerResponse, SyncBadgeState } from "../../services/types";
import { annualView, filters, monthlyView, stepMonth, totals, type Filter, type Scope } from "./model";

let unsubscribe: (() => void) | null = null;
let snapshot: LedgerResponse | null = null;
let version = 0;

Page({
  data: {
    scope: "month" as Scope, month: "", today: "", zone: "", periodLabel: "", current: true,
    filters, weekdays: Array.from("一二三四五六日"), filter: "all" as Filter, selected: "", categoryFilter: "",
    ...totals(null), calendar: null as ReturnType<typeof monthlyView> | null,
    annual: null as ReturnType<typeof annualView> | null, emptyLabel: "", error: "", loading: true,
    syncBadge: "synced" as SyncBadgeState, pendingCount: 0, conflictCount: 0,
    showEditor: false, busy: false, editing: null as LedgerRecord | null,
    activeCategories: [] as string[], formKind: "expense" as LedgerRecord["kind"],
    formCategory: "", formAmount: "", formNote: "", formDate: "", formTime: "",
  },

  onShow() {
    const session = loadSession();
    if (!session) return wx.reLaunch({ url: "/pages/login/index" });
    const today = localParts(session.timezone).date;
    this.setData({ today, zone: session.timezone, month: this.data.month || today.slice(0, 7) });
    unsubscribe?.();
    unsubscribe = subscribeSyncState(({ badge, pendingCount, conflictCount }) => {
      this.setData({ syncBadge: badge, pendingCount, conflictCount });
    }, async () => {
      if (!this.data.showEditor) await this.loadData();
    });
    void this.loadData();
  },

  onUnload() {
    this.onHide();
    snapshot = null;
  },

  onHide() {
    ++version;
    unsubscribe?.();
    unsubscribe = null;
  },

  async onPullDownRefresh() {
    try {
      await drainQueue();
      await this.loadData();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  visibleSnapshot() {
    return snapshot && this.data.pendingCount ? pendingMonth(snapshot, this.data.zone, loadPendingOps()) : snapshot;
  },

  renderView() {
    const data = this.visibleSnapshot();
    const { scope, month, today, zone, filter, selected } = this.data;
    const year = month.slice(0, 4);
    const annual = scope === "year";
    this.setData({
      ...totals(data),
      current: today.startsWith(annual ? year : month),
      periodLabel: year + "年" + (annual ? "" : Number(month.slice(5)) + "月"),
      calendar: annual ? null : monthlyView(data, month, today, zone, filter, selected, this.data.categoryFilter),
      annual: annual ? annualView(snapshot, year, today, filter) : null,
      emptyLabel: (annual ? "这一年" : selected ? dayLabel(selected) : "这个月") + "暂无相应记录",
    });
  },

  async loadData() {
    const request = ++version;
    const { scope, month, zone } = this.data;
    const today = localParts(zone).date;
    const year = month.slice(0, 4);
    const cacheable = scope === "month" && today.startsWith(month);
    const key = "ledger_month_" + month;
    const matches = scope === "year" ? String(snapshot?.year) === year : snapshot?.month === month;
    if (!matches) {
      const saved = cacheable ? readCache<LedgerResponse>(key) : null;
      snapshot = saved && saved.nextCursor == null && saved.records?.length === saved.totalCount ? saved : null;
    }
    this.setData({ today, loading: !snapshot, error: "" });
    this.renderView();
    try {
      const res = scope === "month" ? await fetchLedgerMonth(month, snapshot ?? undefined)
        : await fetchLedgerYear(year, snapshot ?? undefined);
      if (request !== version) return;
      reportRefresh(true);
      if (res.data) {
        snapshot = res.data;
        if (cacheable) replaceView("ledger_", key, snapshot);
      }
      this.renderView();
      this.setData({ loading: false });
    } catch {
      if (request !== version) return;
      reportRefresh(false);
      this.setData({ loading: false, error: snapshot ? "更新失败，显示上次账单" : "账单加载失败，点此重试" });
    }
  },

  changePeriod(scope: Scope, month: string) {
    if (this.data.syncBadge === "offline" && (scope === "year" || !this.data.today.startsWith(month))) {
      return wx.showToast({ title: "离线时只能查看本月账单", icon: "none" });
    }
    this.setData({ scope, month, selected: "", categoryFilter: "" });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    void this.loadData();
  },

  onSwitchScope(event: Tap) {
    const scope = event.currentTarget.dataset.scope as Scope;
    if (scope !== this.data.scope) this.changePeriod(scope, this.data.month);
  },

  onStep(event: Tap) {
    const { scope, month, today } = this.data;
    const delta = Number(event.currentTarget.dataset.delta);
    if (delta > 0 && this.data.current) return;
    const next = stepMonth(month, delta * (scope === "year" ? 12 : 1), today.slice(0, 7));
    if (next !== month) this.changePeriod(scope, next);
  },

  onCurrent() {
    this.changePeriod(this.data.scope, this.data.today.slice(0, 7));
  },

  onJumpMonth(event: Tap) {
    const month = event.currentTarget.dataset.month;
    if (month && month <= this.data.today.slice(0, 7)) this.changePeriod("month", month);
  },

  onChooseDay(event: Tap) {
    const date = event.currentTarget.dataset.date || "";
    if (date > this.data.today) return;
    this.setData({ selected: this.data.selected === date ? "" : date });
    this.renderView();
  },

  onFilter(event: Tap) {
    this.setData({ filter: event.currentTarget.dataset.filter as Filter, categoryFilter: "" });
    this.renderView();
  },

  onCategoryFilter(event: Tap) {
    this.setData({ categoryFilter: event.currentTarget.dataset.category || "" });
    this.renderView();
  },

  categories(kind: LedgerRecord["kind"], original?: string) {
    const source = snapshot?.categories ?? readCache<LedgerResponse>("ledger_month_" + this.data.today.slice(0, 7))?.categories;
    const cats = source?.[kind] || [];
    return original && !cats.includes(original) ? [original, ...cats] : cats;
  },

  onOpenEditor(event: Tap) {
    if (this.data.loading) return;
    const id = event.currentTarget.dataset.id;
    const editing = this.visibleSnapshot()?.records?.find(r => r.id === id) || null;
    if (id && !editing) return;
    const kind = editing?.kind || (this.data.filter === "income" ? "income" : "expense");
    const cats = this.categories(kind, editing?.category);
    const when = localParts(this.data.zone, editing?.occurredAt);
    const defaultDate = when.date.startsWith(this.data.month) ? when.date : this.data.month + "-01";
    this.setData({
      showEditor: true, editing, formKind: kind, activeCategories: cats,
      formAmount: editing ? formatCents(editing.amountCents) : "",
      formCategory: editing?.category || cats[0] || "", formNote: editing?.note || "",
      formDate: editing ? when.date : this.data.selected || defaultDate, formTime: when.time,
    });
  },

  onSyncDetails() { wx.switchTab({ url: "/pages/mine/index" }); },
  noop() {},
  onCloseEditor() {
    if (!this.data.busy) this.setData({ showEditor: false, editing: null });
  },
  onFormKind(event: Tap) {
    const kind = event.currentTarget.dataset.kind as LedgerRecord["kind"];
    if (kind === this.data.formKind) return;
    const cats = this.categories(kind);
    this.setData({ formKind: kind, activeCategories: cats, formCategory: cats[0] || "" });
  },
  onFormAmount(event: Input) { this.setData({ formAmount: event.detail.value }); },
  onFormNote(event: Input) { this.setData({ formNote: event.detail.value }); },
  onFormDate(event: Input) { this.setData({ formDate: event.detail.value }); },
  onFormTime(event: Input) { this.setData({ formTime: event.detail.value }); },
  onFormCategory(event: Tap) { this.setData({ formCategory: event.currentTarget.dataset.category }); },

  async onSaveRecord() {
    const { busy, editing, zone, formDate, formTime, formNote, formKind, formCategory, formAmount } = this.data;
    if (busy) return;
    const amountCents = yuanInputToCents(formAmount);
    if (amountCents === null) return wx.showToast({ title: "请输入正确金额", icon: "none" });
    if (!formCategory) return wx.showToast({ title: "请先在电脑上设置分类并同步", icon: "none" });
    const was = editing && localParts(zone, editing.occurredAt);
    const occurredAt = editing && was?.date === formDate && was.time === formTime
      ? editing.occurredAt : timestamp(zone, formDate, formTime);
    const values = { kind: formKind, amountCents, category: formCategory, note: formNote.trim(), occurredAt };
    const fields = editing ? edits(editing, values) : { changes: values };
    if (!Object.keys(fields.changes).length) return this.onCloseEditor();
    this.setData({ busy: true });
    try {
      const saved = await queueAndSync({
        entity: "ledgerRecord", action: editing ? "update" : "create", id: editing?.id || generateClientId("bk"),
        ...fields, label: values.note || formCategory,
      });
      if (!saved) return;
      this.setData({ showEditor: false, editing: null, filter: "all", categoryFilter: "" });
      this.changePeriod("month", formDate.slice(0, 7));
    } finally {
      this.setData({ busy: false });
    }
  },

  async onDeleteRecord() {
    const { editing, busy } = this.data;
    if (!editing || busy) return;
    const label = editing.note || editing.category;
    if (!await confirmDelete("删除账单", label)) return;
    this.setData({ busy: true });
    try {
      const saved = await queueAndSync({ entity: "ledgerRecord", action: "delete", id: editing.id, label });
      if (!saved) return;
      this.setData({ showEditor: false, editing: null });
      await this.loadData();
    } finally {
      this.setData({ busy: false });
    }
  },
});
