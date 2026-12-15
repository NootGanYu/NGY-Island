import { act, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import { GoldPricePanel } from "../../src/features/gold-price/GoldPrice";
import { goldFeed } from "../../src/features/gold-price/goldFeed";
import { GOLD_ALERTS_KEY, loadGoldAlerts } from "../../src/features/gold-price/storage";
import { IslandGoldAlerts } from "../../src/windows/island/IslandGoldAlerts";
import { installSameWindowStorageEvents } from "../../src/lib/sameWindowStorageEvents";
import { isIslandHeld } from "../../src/windows/island/islandHold";

Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
const locale = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "zh-CN";
localStorage.setItem(LOCALE_STORAGE_KEY, locale);
localStorage.removeItem(GOLD_ALERTS_KEY);
const t = TRANSLATIONS[locale].goldPrice;
const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
let price = 795;
let requests = 0;
let sounds = 0;
let openings = 0;
let offline = false;
let quiet = false;
let collapse: () => void;
const originalPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = async () => { sounds++; };
installSameWindowStorageEvents();
mockWindows("main");
mockIPC((command) => {
  // The real IPC returns after storage events emitted by the island itself.
  if (command === "plugin:window|is_visible") return new Promise((resolve) => setTimeout(() => resolve(true), 10));
  if (command !== "get_gold_quote") return;
  requests++;
  if (offline) throw new Error("network down");
  return { price, prevClose: 797, high: 820, low: 750, quotedAt: Date.now() };
});
function Island() {
  const [expanded, setExpanded] = useState(true);
  collapse = () => setExpanded(false);
  return <>
    <IslandGoldAlerts expanded={expanded} quiet={quiet} onOpen={() => { openings++; setExpanded(true); }} />
    {expanded && <GoldPricePanel active />}
  </>;
}
const messages: string[] = [];
function check(condition: unknown, label: string) {
  if (!condition) throw new Error(label);
  messages.push("PASS " + label);
}
const render = () => act(async () => {
  root.render(<StrictMode><I18nProvider><Island /></I18nProvider></StrictMode>);
});
const click = (selector: string) => act(async () => {
  const control = fixture.querySelector<HTMLElement>(selector);
  if (!control) throw new Error("Missing " + selector);
  control.click();
});
const type = (name: string, value: string) => act(async () => {
  const input = fixture.querySelector<HTMLInputElement>("input[name=" + name + "]")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const tick = (amount: number) => act(async () => {
  price = amount;
  await goldFeed.refresh();
});
const notice = () => fixture.querySelector(".gold-price-notice");
const settings = () => click(".gold-price__alerts");
const save = () => click('button[type="submit"]');
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
const close = () => click(".gold-price-notice button");
try {
  await render();
  await settings();
  check(!loadGoldAlerts().enabled, "No alerts on first run");
  await save();
  check(fixture.textContent?.includes(t.missingPrice), "A price is required");
  await type("upper", "800");
  await type("lower", "805");
  await save();
  check(fixture.textContent?.includes(t.invalidRange), "Reject inverted limits");
  await type("lower", "790.00");
  await click("[name=popup]");
  await save();
  check(fixture.textContent?.includes(t.missingChannel), "Require at least one notification method");
  await click("[name=popup]");
  await save();
  check(loadGoldAlerts().enabled && fixture.textContent?.includes("800.00"), "Saved limits visible beside refresh");
  await act(async () => collapse());
  await tick(800);
  await settle();
  check(openings === 1 && sounds === 0 && notice()?.textContent?.includes("800.00") && isIslandHeld(), "Exact upper hit opens a held island without sound");
  await close();
  check(!isIslandHeld(), "Dismiss releases the hold");
  await tick(801);
  check(!notice(), "No repeat above the upper limit");
  offline = true;
  await tick(795);
  offline = false;
  await tick(802);
  check(!notice(), "A failed request cannot rearm");
  await tick(795);
  await tick(800.12);
  await settle();
  check(notice()?.textContent?.includes("800.12") && openings === 1, "Re-entry alerts in place on expanded island");
  await close();
  await settings();
  await click("[name=popup]");
  await click("[name=sound]");
  await save();
  await act(async () => collapse());
  await tick(790);
  check(sounds === 1 && openings === 1 && !notice(), "Sound-only at exact lower price, no page switch");
  await tick(789);
  check(sounds === 1, "Only one chime until reset");
  await act(async () => { root.unmount(); });
  const stopped = requests;
  await tick(795);
  check(requests === stopped, "No listener remains after unmount");
  const replacement = createRoot(fixture);
  await act(async () => { replacement.render(<I18nProvider><Island /></I18nProvider>); });
  await settings();
  await click("[name=popup]");
  await type("upper", "");
  await save();
  await settle();
  check(sounds === 2 && notice(), "Both methods with one threshold and an already met target");
  await close();
  await tick(798);
  quiet = true;
  await act(async () => { replacement.render(<I18nProvider><Island /></I18nProvider>); });
  await tick(788);
  check(!notice() && sounds === 2, "Game mode defers the alert");
  quiet = false;
  await act(async () => { replacement.render(<I18nProvider><Island /></I18nProvider>); });
  await settle();
  check(notice() && sounds === 3, "A still-valid quote can alert after quiet ends");
  await close();
  await settings();
  await click('.gold-alert-form__footer button[type="button"]');
  check(!loadGoldAlerts().enabled && loadGoldAlerts().lower === 790, "Turning alerts off keeps the last thresholds");
  await act(async () => collapse());
  const disabled = requests;
  await tick(800);
  check(requests === disabled, "No background polling after turning alerts off");
  await act(async () => { replacement.unmount(); });
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  messages.push("FAIL " + String(error));
  document.documentElement.dataset.testResult = "failed";
} finally {
  HTMLMediaElement.prototype.play = originalPlay;
  localStorage.removeItem(GOLD_ALERTS_KEY);
}
document.getElementById("results")!.textContent = messages.join("\n");
