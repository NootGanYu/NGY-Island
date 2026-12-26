import { act } from "react";
import { emit } from "@tauri-apps/api/event";
import { TRANSLATIONS } from "../../src/i18n";
import { setNativePluginInstalled } from "../../src/features/plugins/native";
import { STORAGE_KEY } from "../../src/features/appearance/storage";
import { FOREGROUND_FULLSCREEN_CHANGED_EVENT } from "../../src/windows/island/api";
import { PANEL_PREVIEW_STORAGE_KEY, requestPanelPreview } from "../../src/windows/settings/storage";
import { PREVIEW_IDLE_MS } from "../../src/windows/settings/panelPreview";
import {
  DIANGUANJIA_READ_IDS_KEY, DIANGUANJIA_SETTINGS_KEY, DIANGUANJIA_STATE_CHANGED_EVENT, EMPTY_DIANGUANJIA_SNAPSHOT,
  type DianguanjiaEvent, type DianguanjiaStateSnapshot,
} from "../../src/features/dianguanjia";

export async function checkDianguanjia({ mount, click, settle, check }: {
  mount: () => void;
  click: (selector: string) => Promise<void>;
  settle: (ms: number) => Promise<void>;
  check: (condition: unknown, message: string) => void;
}) {
  const english = new URLSearchParams(location.search).get("lang") === "en";
  const t = TRANSLATIONS[english ? "en" : "zh-CN"];
  const settings = async (patch: object) => act(async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(STORAGE_KEY)!), ...patch }));
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
  });
  const event = (seq: number, level: DianguanjiaEvent["level"]): DianguanjiaEvent => ({
    eventId: String(seq), seq, level, title: "A very long event title".repeat(5), body: "Details",
    category: "test", occurredAt: Date.now(), receivedAt: Date.now(), url: "https://example.com/",
  });
  const read = event(1, "critical");
  const info = event(2, "info");
  const old = event(3, "warning");
  const panel = { headline: "Overview", collapsedText: "点金 ¥599.99 · 今日已采账户", tone: "warning" as const,
    updatedAt: Date.now(), rows: [], metrics: [] };
  const publish = async (events: DianguanjiaEvent[], liveEvent?: DianguanjiaEvent) => {
    await act(async () => {
      await emit<DianguanjiaStateSnapshot>(DIANGUANJIA_STATE_CHANGED_EVENT, {
        ...EMPTY_DIANGUANJIA_SNAPSHOT, status: "connected", enabled: true, panel, events, isLive: !!liveEvent, liveEvent,
      });
    });
  };
  const bar = () => document.querySelector<HTMLElement>(".island__collapsed")!;
  const alert = () => bar().querySelector<HTMLElement>(".dgj-alert-popup");
  const tucked = () => Boolean(document.querySelector(".island--tucked"));
  const checkCount = (count: number) => {
    const popup = alert();
    const button = popup?.closest("button");
    check(popup?.querySelector(".dgj-alert-popup__count")?.textContent === t.dianguanjia.preview.alertCount(count)
      && button?.getAttribute("aria-label") === t.dianguanjia.preview.openReminder(count), `Shows ${count} unread alerts`);
    check(popup && popup.clientWidth > 0 && popup.scrollWidth <= popup.clientWidth + 1 && popup.clientHeight <= bar().clientHeight,
      `Alert fits in one line at ${bar().offsetWidth}px (${popup?.scrollWidth}/${popup?.clientWidth})`);
    check(!bar().innerText.includes(info.title) && !bar().innerText.includes(panel.collapsedText)
      && !bar().querySelector<HTMLElement>(".island__agent-light")?.offsetWidth, "Count has the full bar, without summary or other slots");
  };
  setNativePluginInstalled("dianguanjia", true);
  localStorage.setItem(DIANGUANJIA_READ_IDS_KEY, JSON.stringify([read.eventId]));
  localStorage.setItem(DIANGUANJIA_SETTINGS_KEY, JSON.stringify({ notifyFilter: "all" }));
  await settings({ collapsedWidth: english ? 160 : 252, collapsedPadding: english ? 32 : 14, collapsedAutoWidth: false,
    messagePreviewSeconds: 8, autoTuck: false, collapsedHidden: [] });
  await act(async () => { mount(); });
  await settle(350);
  await publish([old, read]);
  check(!alert() && !bar().textContent?.includes(panel.collapsedText), "No permanent summary or cold-start alert");
  await publish([info, old, read], info);
  check(!alert(), "Live info stays quiet, including with the legacy all preference");

  const warning = event(4, "warning");
  await publish([warning, info, old, read], warning);
  checkCount(2);
  check(english || alert()?.innerText.includes(t.dianguanjia.title), "The usual island width shows the source");
  await settle(550);
  const critical = event(5, "critical");
  await publish([critical, warning, info, old, read], critical);
  await settle(550);
  checkCount(3);
  await publish([critical, info, old, read]); // Resolution does not extend the new timeout.
  checkCount(2);
  await settle(550);
  check(!alert() && !tucked() && bar().querySelector<HTMLElement>(".island__agent-light")?.offsetWidth,
    "One second after the last alert the usual bar returns");
  await publish([critical, info, old, read], critical);
  check(!alert(), "Duplicate event does not replay the alert");

  const batch = Array.from({ length: 200 }, (_, i) => event(100 + i, "warning"));
  await publish(batch, batch[0]);
  checkCount(200);
  await publish([]);
  check(!alert(), "Resolving the last alert hides the count immediately");
  await act(async () => { await emit(FOREGROUND_FULLSCREEN_CHANGED_EVENT, { active: true, onIslandMonitor: true }); });
  await publish(batch, batch[1]);
  check(!alert(), "Game mode stays quiet");
  await act(async () => { await emit(FOREGROUND_FULLSCREEN_CHANGED_EVENT, { active: false, onIslandMonitor: false }); });
  check(!alert(), "Leaving game mode does not replay an alert");

  await click(".island__open-button");
  const expanded = event(6, "warning");
  await publish([expanded], expanded);
  check(!alert() && document.querySelector(".island--expanded") && !document.querySelector(".dgj-page"), "Does not interrupt an open page");
  await click(`[aria-label="${t.island.tuckToTop}"]`);
  check(tucked(), "Starts tucked");
  const quiet = event(7, "info");
  await publish([quiet], quiet);
  check(tucked() && !alert(), "Live info leaves the edge alone");
  await settings({ collapsedHidden: ["dianguanjia"] });
  const hidden = event(8, "warning");
  await publish([hidden], hidden);
  check(tucked() && !alert(), "Hidden plugin leaves the edge alone");
  await settings({ collapsedHidden: [], collapsedAutoWidth: true, collapsedAutoWidthMin: 160, collapsedAutoWidthMax: 280 });
  await act(async () => {
    requestPanelPreview("dianguanjia", { local: !english });
    if (english) window.dispatchEvent(new StorageEvent("storage", {
      key: PANEL_PREVIEW_STORAGE_KEY, newValue: localStorage.getItem(PANEL_PREVIEW_STORAGE_KEY),
    }));
  });
  await settle(450);
  check(alert()?.innerText.includes(t.dianguanjia.preview.sample), "The settings preview is clearly marked as a sample");
  await settle(PREVIEW_IDLE_MS - 350);
  check(tucked() && !alert(), "The settings preview restores the original tucked state");

  const edge = event(9, "critical");
  await publish([edge, old, read, info], edge);
  await settle(500);
  check(!tucked() && !document.querySelector(".island--expanded"), "Slides out without opening a page");
  checkCount(2);
  await settle(550);
  await settle(60);
  check(tucked() && !alert(), "Returns to the edge at one second without another hover delay");
  const clickThrough = event(10, "warning");
  await publish([clickThrough, info], clickThrough);
  await settle(400);
  await click("[data-dianguanjia-alert] > .island__open-button");
  check(!tucked() && !alert() && document.querySelectorAll(".dgj-event").length === 2, "Click stays on Reminders and keeps info accessible");
}
