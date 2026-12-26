import { act, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { emit } from "@tauri-apps/api/event";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import {
  CollapsedDianguanjia,
  DianguanjiaAlertActions,
  DianguanjiaAlertPopup,
  DianguanjiaPage,
  DIANGUANJIA_STATE_CHANGED_EVENT,
  EMPTY_DIANGUANJIA_SNAPSHOT,
  useDianguanjia,
  type DianguanjiaController,
  type DianguanjiaEvent,
  type DianguanjiaPanel,
  type DianguanjiaStateSnapshot,
  type DianguanjiaSubTab,
} from "../../src/features/dianguanjia";
import { NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY } from "../../src/features/plugins/native";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const query = new URLSearchParams(location.search);
const rawLang = query.get("lang");
const locale = rawLang === "en" || rawLang === "es" || rawLang === "ja" || rawLang === "ko" ? rawLang : "zh-CN";
const theme = query.get("theme") === "light" ? "light" : "dark";
document.documentElement.dataset.theme = theme;
localStorage.setItem(LOCALE_STORAGE_KEY, locale);

const t = TRANSLATIONS[locale].dianguanjia;
const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
const log: string[] = [];
const openedUrls: string[] = [];

function check(ok: unknown, label: string) {
  if (!ok) throw new Error(label);
  log.push(`PASS ${label}`);
}

const now = Date.now();
const samplePanel: DianguanjiaPanel = {
  collapsedText: "3 店异常",
  headline: "3 家门店需要处理",
  subtitle: "美团 14 家营业中 · 2 家推广告警",
  tone: "warning",
  updatedAt: now - 400_000,
  ttlSeconds: 300,
  metrics: [
    { label: "今日预计收入", value: "¥12,480", delta: "+8.4%", tone: "success" },
    { label: "异常门店", value: "3", delta: "会话 1 · 推广 2", tone: "danger" },
  ],
  rows: [
    {
      id: "shop-1",
      title: "黄焖鸡米饭（大学城店）",
      detail: "美团登录态已过期",
      value: "待重登",
      badge: "会话过期",
      tone: "danger",
      url: "https://fbkjsj.cn:18083/merchant/sessions?shop=01",
    },
    {
      id: "shop-bad-url",
      title: "非法外链测试店",
      detail: "此行链接不安全，不应渲染为可点按钮",
      tone: "normal",
      url: "javascript:alert(1)",
    },
  ],
};

const sampleEvents: DianguanjiaEvent[] = [
  {
    eventId: "evt_1",
    seq: 2,
    groupKey: "session:shop-1",
    level: "critical",
    category: "session",
    title: "黄焖鸡米饭会话已过期",
    body: "美团 Cookie 失效，采集已暂停。",
    url: "https://fbkjsj.cn:18083/merchant/sessions?shop=01",
    occurredAt: now - 120_000,
    receivedAt: now - 119_000,
  },
  {
    eventId: "evt_2",
    seq: 1,
    groupKey: "report:daily",
    level: "info",
    category: "report",
    title: "早间经营简报已生成",
    body: "昨日总营收 ¥19,840。",
    occurredAt: now - 3_600_000,
    receivedAt: now - 3_599_000,
  },
];

function Harness({ panel = samplePanel, expired = true }) {
  const [subTab, setSubTab] = useState<DianguanjiaSubTab>("overview");
  const [readIds, setReadIds] = useState<string[]>([]);
  const unreadCount = sampleEvents.filter((e) => !readIds.includes(e.eventId)).length;
  const controller: DianguanjiaController = {
    installed: true,
    snapshot: {
      enabled: true,
      status: "connected",
      email: "owner@fbkjsj.cn",
      serverUrl: "https://fbkjsj.cn/ngy-sync",
      cursor: 2,
      panel,
      events: sampleEvents,
      lastConnectedAt: now,
      errorCode: null,
      isLive: false,
      liveEvent: null,
    },
    settings: { notifyFilter: "all" },
    readIds,
    unreadCount,
    expired,
    now,
    reconnect: async () => {},
    openUrl: async (url) => {
      if (url) openedUrls.push(url);
    },
    markRead: (id) => setReadIds((prev) => (prev.includes(id) ? prev : [...prev, id])),
    markAllRead: () => setReadIds(sampleEvents.map((e) => e.eventId)),
    setNotifyFilter: () => {},
  };

  return (
    <I18nProvider>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <CollapsedDianguanjia installed status="connected" panel={samplePanel} hidden={false} onOpen={() => setSubTab("overview")} />
        <DianguanjiaAlertPopup event={sampleEvents[0]} />
        <DianguanjiaAlertActions
          event={sampleEvents[0]}
          onOpenUrl={(url) => openedUrls.push(url)}
          onDismiss={() => {}}
        />
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <DianguanjiaPage
          controller={controller}
          subTab={subTab}
          onSubTabChange={setSubTab}
          onOpenSyncSettings={() => {}}
        />
      </div>
    </I18nProvider>
  );
}

async function checkConnection() {
  const original = new Map([NATIVE_PLUGINS_KEY, DISABLED_NATIVE_PLUGINS_KEY].map((key) => [key, localStorage.getItem(key)]));
  localStorage.setItem(NATIVE_PLUGINS_KEY, JSON.stringify(["dianguanjia"]));
  localStorage.removeItem(DISABLED_NATIVE_PLUGINS_KEY);
  Object.assign(globalThis, { isTauri: true });
  mockWindows("main");
  const connecting: DianguanjiaStateSnapshot = { ...EMPTY_DIANGUANJIA_SNAPSHOT, enabled: true, status: "connecting" };
  const paused: DianguanjiaStateSnapshot = { ...connecting, status: "signed_out", errorCode: "dianguanjia:credential_access" };
  const ready: DianguanjiaStateSnapshot = { ...connecting, status: "connected", panel: samplePanel };
  const publish = (state: DianguanjiaStateSnapshot) => emit(DIANGUANJIA_STATE_CHANGED_EVENT, state);
  let starts = 0;
  let stops = 0;
  let retries = 0;
  let openSettings = 0;
  mockIPC(async (command, args) => {
    if (command === "dianguanjia_set_enabled") {
      if (!(args as { enabled: boolean }).enabled) {
        stops++;
        return EMPTY_DIANGUANJIA_SNAPSHOT;
      }
      starts++;
      // A cached keychain denial can arrive before the command reply.
      await publish(paused);
      return connecting;
    }
    if (command === "dianguanjia_reconnect") {
      retries++;
      await publish(ready);
      return connecting;
    }
    return null;
  }, { shouldMockEvents: true });

  function Connection() {
    const controller = useDianguanjia({ manageLifecycle: true });
    return <DianguanjiaPage controller={controller} subTab="overview" onSubTabChange={() => {}}
      onOpenSyncSettings={() => { openSettings++; }} />;
  }
  try {
    await act(async () => {
      root.render(<StrictMode><I18nProvider><Connection /></I18nProvider></StrictMode>);
    });
    check(!fixture.querySelector(".dgj-skeleton"), "fast credential failure is not overwritten by the connecting reply");
    check(starts === 1, "StrictMode starts a single subscription");
    check(fixture.textContent?.includes(t.settings.openSyncSettings), "denied credential directs the user to account access");
    await act(async () => { fixture.querySelector<HTMLButtonElement>(".dgj-btn")?.click(); });
    check(openSettings === 1 && retries === 0, "authorization opens account settings without silently retrying");
    await act(async () => { await publish(connecting); });
    check(fixture.textContent?.includes(t.overview.loadingTitle), "restoring the account starts a new subscription");
    await act(async () => { await publish(ready); });
    check(fixture.textContent?.includes(samplePanel.headline), "restored connection replaces the skeleton with live data");
    await act(async () => { await publish({ ...connecting, status: "signed_out" }); });
    check(fixture.textContent?.includes(t.overview.signedOutTitle), "no stored session still shows ordinary sign-in");
    await act(async () => { await publish({ ...connecting, status: "reconnecting" }); });
    await act(async () => { fixture.querySelector<HTMLButtonElement>(".dgj-btn")?.click(); });
    check(retries === 1 && fixture.textContent?.includes(samplePanel.headline), "late reconnect reply cannot replace ready");
    await act(async () => {
      localStorage.setItem(DISABLED_NATIVE_PLUGINS_KEY, JSON.stringify(["dianguanjia"]));
      window.dispatchEvent(new StorageEvent("storage", { key: DISABLED_NATIVE_PLUGINS_KEY }));
    });
    await act(async () => { await publish(ready); });
    check(stops === 1 && !fixture.querySelector(".dgj-overview"), "disabling ignores late updates");
  } finally {
    await act(async () => { root.render(null); });
    for (const [key, value] of original) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  }
}

async function run() {
  await checkConnection();
  const balancePanel: DianguanjiaPanel = {
    ...samplePanel,
    headline: "暂无待处理异常",
    subtitle: "美团点金推广 · 共享账户仅计一次",
    tone: "normal",
    updatedAt: now,
    metrics: [
      { label: "待处理", value: "0" },
      { label: "今日已采账户", value: "1" },
      { label: "已采账户余额", value: "¥244.05" },
    ],
    rows: [{
      id: "shared",
      title: "示例比萨（国际广场店）等14家店",
      detail: "今日 14:33 采集",
      badge: "点金 ABC123",
      value: "¥244.05",
    }],
  };
  await act(async () => {
    root.render(<StrictMode><Harness panel={balancePanel} expired={false} /></StrictMode>);
  });
  const header = fixture.querySelector<HTMLElement>(".dgj-page__header")!;
  const overview = fixture.querySelector<HTMLElement>(".dgj-overview")!;
  check(!header.textContent?.includes(t.title) && !header.querySelector("svg"), "no redundant shop heading or icon");
  check(header.textContent?.includes(t.status.live) && header.querySelector("time"), "connection and update time share the header");
  check(overview.getBoundingClientRect().bottom - header.getBoundingClientRect().top <= 135, "one account fits in 135px including the header");
  check(overview.querySelectorAll(".dgj-metric").length === 3 && overview.textContent?.includes("点金 ABC123"), "preserves metrics and account badge");

  const page = fixture.querySelector<HTMLElement>(".dgj-page")!;
  page.style.width = "320px";
  page.style.setProperty("--island-font-scale", "1.3");
  const value = page.querySelector<HTMLElement>(".dgj-row__value")!;
  check(header.scrollWidth <= header.clientWidth && overview.scrollWidth <= overview.clientWidth, "compact panel fits a narrow island at larger text scale");
  check(value.textContent === "¥244.05" && value.scrollWidth <= value.clientWidth, "account amount stays readable");
  page.style.removeProperty("width");
  page.style.removeProperty("--island-font-scale");

  await act(async () => {
    root.render(<StrictMode><Harness /></StrictMode>);
  });

  check(fixture.querySelector(".dgj-collapsed")?.textContent?.includes("3 店异常"), "collapsed slot renders collapsedText");
  check(fixture.querySelector(".dgj-status")?.textContent?.includes(t.status.expired), "expired TTL badge renders");
  check(fixture.querySelector(".dgj-overview--expired") !== null, "expired panel dims metrics and rows");
  check(fixture.querySelectorAll("button.dgj-row--clickable").length === 1, "only safe https row renders clickable button");

  await act(async () => {
    fixture.querySelector<HTMLButtonElement>("button.dgj-row--clickable")?.click();
  });
  check(openedUrls[0] === "https://fbkjsj.cn:18083/merchant/sessions?shop=01", "clicking safe row opens https URL");

  const tabs = [...fixture.querySelectorAll<HTMLButtonElement>(".dgj-segmented__tab")];
  check(tabs[1]?.textContent?.includes("2"), "reminders tab shows unread count 2");

  await act(async () => {
    tabs[1]?.click();
  });
  check(fixture.querySelectorAll(".dgj-event").length === 2, "reminders tab renders both events");
  check(!header.querySelector("time"), "reminders do not show the overview timestamp");

  const filterButtons = [...fixture.querySelectorAll<HTMLButtonElement>(".dgj-filter-pill")];
  await act(async () => {
    filterButtons[1]?.click();
  });
  check(fixture.querySelectorAll(".dgj-event").length === 1, "important filter hides info event");

  await act(async () => {
    fixture.querySelector<HTMLButtonElement>(".dgj-text-btn")?.click();
  });
  check(tabs[1]?.querySelector(".dgj-segmented__badge") === null, "mark all read clears unread badge");
  check(fixture.scrollWidth <= fixture.clientWidth + 1, "no horizontal overflow in 520px panel");

  document.getElementById("results")!.textContent = log.join("\n");
  document.documentElement.dataset.testResult = "passed";
}

run().catch((error) => {
  document.getElementById("results")!.textContent = [...log, `FAIL ${error instanceof Error ? error.message : String(error)}`].join("\n");
  document.documentElement.dataset.testResult = "failed";
});
