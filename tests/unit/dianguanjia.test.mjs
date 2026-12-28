import assert from "node:assert/strict";
import test from "node:test";
import {
  appendReadIds,
  pendingDianguanjiaCount,
  countUnreadEvents,
  filterDianguanjiaEvents,
  isImportantEvent,
  isPanelExpired,
  isSafeHttpsUrl,
  shouldPreviewLiveEvent,
} from "../../src/features/dianguanjia/model.ts";
import {
  isCollapsedSlotSupported,
  isNativePluginSupported,
  MACOS_V1_PLATFORM_CAPABILITIES,
  WINDOWS_PLATFORM_CAPABILITIES,
} from "../../src/lib/platformCapabilities.ts";
import { normalizeCollapsedLayout, visibleCollapsedSlots } from "../../src/features/appearance/collapsedLayout.ts";
import { isPageEnabled } from "../../src/windows/island/features.ts";

const sampleEvent = (overrides = {}) => ({
  eventId: "evt_1",
  seq: 1,
  groupKey: "cpc:shop-1",
  level: "warning",
  category: "cpc",
  title: "余额不足",
  body: "低于预警线",
  url: "https://fbkjsj.cn:18083/merchant/cpc?shop=01",
  occurredAt: 1_797_953_600_000,
  receivedAt: 1_797_953_600_100,
  ...overrides,
});

const samplePanel = (overrides = {}) => ({
  collapsedText: "3 店异常",
  headline: "3 家门店需要处理",
  subtitle: "美团 14 家营业中",
  tone: "warning",
  updatedAt: 1_000_000,
  ttlSeconds: 300,
  metrics: [],
  rows: [],
  ...overrides,
});

test("isSafeHttpsUrl allows clean https URLs and rejects unsafe schemes or credentials", () => {
  assert.equal(isSafeHttpsUrl("https://fbkjsj.cn:18083/merchant/cpc?shop=02"), true);
  for (const bad of [
    "",
    "  ",
    null,
    undefined,
    "http://fbkjsj.cn/a",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "https://user:pass@fbkjsj.cn/a",
    "https://fbkjsj.cn/a b",
  ]) {
    assert.equal(isSafeHttpsUrl(bad), false, `expected reject for ${String(bad)}`);
  }
});

test("isPanelExpired checks updatedAt + ttlSeconds boundary", () => {
  const panel = samplePanel({ updatedAt: 1_000_000, ttlSeconds: 300 });
  assert.equal(isPanelExpired(panel, 1_300_000), false);
  assert.equal(isPanelExpired(panel, 1_300_001), true);
  assert.equal(isPanelExpired(samplePanel({ ttlSeconds: null }), 9_999_999), false);
  assert.equal(isPanelExpired(null, 9_999_999), false);
});

test("shouldPreviewLiveEvent only allows live warning and critical alerts", () => {
  const info = sampleEvent({ level: "info" });
  const warn = sampleEvent({ level: "warning" });
  const crit = sampleEvent({ level: "critical" });

  assert.equal(shouldPreviewLiveEvent(warn, false), false);
  assert.equal(shouldPreviewLiveEvent(crit, false), false);
  assert.equal(shouldPreviewLiveEvent(undefined, true), false);
  assert.equal(shouldPreviewLiveEvent(info, true), false);
  assert.equal(shouldPreviewLiveEvent(warn, true), true);
  assert.equal(shouldPreviewLiveEvent(crit, true), true);
});

test("filterDianguanjiaEvents, countUnreadEvents, and appendReadIds enforce 500-item cap", () => {
  const events = [
    sampleEvent({ eventId: "e1", level: "info" }),
    sampleEvent({ eventId: "e2", level: "warning" }),
    sampleEvent({ eventId: "e3", level: "critical" }),
  ];
  assert.equal(filterDianguanjiaEvents(events, "all").length, 3);
  assert.deepEqual(
    filterDianguanjiaEvents(events, "important").map((e) => e.eventId),
    ["e2", "e3"],
  );
  assert.equal(countUnreadEvents(events, ["e1"]), 2);
  assert.equal(countUnreadEvents(events.filter(isImportantEvent), ["e2"]), 1);

  const many = Array.from({ length: 520 }, (_, i) => `id_${i}`);
  const capped = appendReadIds([], many);
  assert.equal(capped.length, 500);
  assert.equal(capped[0], "id_20");
  assert.equal(capped[499], "id_519");
});

test("collapsed badge follows the inbox total, never a balance, store count or a stale summary", () => {
  const count = (panel) => pendingDianguanjiaCount(true, "connected", panel, false);
  const pending = (value) => samplePanel({ collapsedText: "5 条待处理", metrics: [
    { label: "今日已采账户", value: "34" }, { label: "待处理", value },
  ] });
  assert.equal(count(pending(" 103 ")), 103);
  for (const value of ["0", "  ", "-1", "3.5", "1e3", "1,234", "9007199254740992"]) {
    assert.equal(count(pending(value)), 0);
  }
  for (const collapsedText of ["点金 ¥244.05", "暂无异常", "3 店异常", "22", undefined]) {
    assert.equal(count(samplePanel({ collapsedText, tone: "normal" })), 0);
  }
  assert.equal(count(samplePanel({ collapsedText: "3 条待处理" })), 3);
  assert.equal(count(null), 0);
});

test("unavailable or expired panels cannot leave a badge behind", () => {
  const panel = samplePanel({ metrics: [{ label: "待处理", value: "3" }] });
  assert.equal(pendingDianguanjiaCount(false, "connected", panel, false), 0);
  assert.equal(pendingDianguanjiaCount(true, "connected", panel, true), 0);
  assert.equal(pendingDianguanjiaCount(true, "reconnecting", panel, false), 3);
  for (const status of ["signed_out", "disabled", "forbidden", "disabled_on_server", "error"]) {
    assert.equal(pendingDianguanjiaCount(true, status, panel, false), 0);
  }
});

test("dianguanjia is supported on both Windows and macOS and stays outside Messages page", () => {
  assert.equal(isNativePluginSupported("dianguanjia", WINDOWS_PLATFORM_CAPABILITIES), true);
  assert.equal(isNativePluginSupported("dianguanjia", MACOS_V1_PLATFORM_CAPABILITIES), true);
  assert.equal(isCollapsedSlotSupported("dianguanjia", WINDOWS_PLATFORM_CAPABILITIES), true);
  assert.equal(isCollapsedSlotSupported("dianguanjia", MACOS_V1_PLATFORM_CAPABILITIES), true);

  const layout = normalizeCollapsedLayout(["pulse", "text", "music"]);
  assert.equal(layout.includes("dianguanjia"), true);
  assert.equal(visibleCollapsedSlots(layout, [], MACOS_V1_PLATFORM_CAPABILITIES).includes("dianguanjia"), true);
  assert.equal(visibleCollapsedSlots(layout, ["dianguanjia"], WINDOWS_PLATFORM_CAPABILITIES).includes("dianguanjia"), false);

  const onlyDianguanjia = {
    todo: false,
    music: false,
    clipboard: false,
    shelf: false,
    qq: false,
    wechat: false,
    qqMail: false,
    agents: false,
    translation: false,
    dianguanjia: true,
  };
  assert.equal(isPageEnabled("dianguanjia", onlyDianguanjia), true);
  assert.equal(isPageEnabled("qq", onlyDianguanjia), false);
});
