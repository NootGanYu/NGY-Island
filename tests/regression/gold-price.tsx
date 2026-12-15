import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC } from "@tauri-apps/api/mocks";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import { CollapsedGoldPrice, GoldPricePanel } from "../../src/features/gold-price/GoldPrice";

Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
const query = new URLSearchParams(location.search);
const locale = query.get("lang") === "en" ? "en" : "zh-CN";
localStorage.setItem(LOCALE_STORAGE_KEY, locale);
const t = TRANSLATIONS[locale].goldPrice;
const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
let calls = 0;
let fail = true;
let open = false;
let age = 0;
mockIPC((command) => {
  if (command !== "get_gold_quote") return;
  calls++;
  if (fail) throw new Error("offline");
  return { price: 798.11, prevClose: 797.51, high: 801, low: 788, quotedAt: Date.now() - age };
});
const log: string[] = [];
function check(ok: unknown, label: string) {
  if (!ok) throw new Error(label);
  log.push("PASS " + label);
}
async function render(mode: "off" | "bar" | "panel" | "preview") {
  await act(async () => {
    root.render(<StrictMode><I18nProvider>
      {mode !== "panel" && <CollapsedGoldPrice active={mode !== "off"} onOpen={() => { open = true; }} />}
      {mode !== "bar" && <GoldPricePanel active={mode !== "off"} />}
    </I18nProvider></StrictMode>);
  });
}
const refresh = () => act(async () => { fixture.querySelector<HTMLButtonElement>(".gold-price .gold-price__icon")!.click(); });
const bar = () => fixture.querySelector<HTMLButtonElement>(".gold-price-bar")!;
try {
  await render("off");
  check(calls === 0, "Tucked bar and inactive panel do not fetch");
  await render("bar");
  check(calls === 1 && bar().title.includes(t.unavailable) && !bar().textContent?.includes("¥"), "No invented first price on failure");
  bar().click();
  check(open, "Click opens quote details");
  await render("panel");
  fail = false;
  await refresh();
  check(calls === 2 && ["798.11", "+0.60", "+0.08%", "788.00", "797.51", "801.00", "UTC+8", t.source]
    .every((value) => fixture.textContent?.includes(value)), "Manual retry reads actual quote fields");
  await render("preview");
  check(calls === 2 && bar().textContent?.includes("¥798.11"), "Panel and bar share a single snapshot");
  for (const [width, scale] of [[264, 1.3], [320, 1], [360, 1.5]]) {
    fixture.style.width = width + "px";
    fixture.style.setProperty("--island-font-scale", String(scale));
    const panel = fixture.querySelector<HTMLElement>(".gold-price")!;
    check(panel.scrollWidth <= panel.clientWidth, "No horizontal overflow at " + width + "px");
  }
  fixture.style.width = "320px";
  fixture.style.setProperty("--island-font-scale", "1");
  if (!query.has("preview")) {
    fail = true;
    await refresh();
    check(bar().title.includes(t.offline) && fixture.textContent?.includes("798.11"), "Offline quote is clearly labelled");
    fail = false;
    age = 240_000;
    await refresh();
    check(bar().title.includes(t.offline), "Earlier data never replaces the last good quote");
    await act(async () => { root.unmount(); });
  }
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  log.push("FAIL " + String(error));
  document.documentElement.dataset.testResult = "failed";
}
if (!query.has("preview")) document.getElementById("results")!.textContent = log.join("\n");
