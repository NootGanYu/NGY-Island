import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import "../../src/components/settings/SettingsDialog.css";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import { withPluginDataLock } from "../../src/lib/pluginDataLock";
import { installSameWindowStorageEvents } from "../../src/lib/sameWindowStorageEvents";
import { ManualQuotaIslandPanel } from "../../src/features/agent-status/ManualQuotaIslandPanel";
import { useManualResets } from "../../src/features/agent-status/useManualResets";
import { useAntigravityReset } from "../../src/features/agent-status/useAntigravityReset";
import { MANUAL_RESETS_KEY, loadManualResets } from "../../src/features/agent-status/storage";

document.documentElement.dataset.theme = "dark";
const lang = new URLSearchParams(location.search).get("lang");
const locale = lang === "en" || lang === "es" || lang === "ko" || lang === "ja" ? lang : "zh-CN";
const t = TRANSLATIONS[locale].settings.agent.tools.manual;
const fixture = document.querySelector<HTMLElement>("#fixture")!;
const root = createRoot(fixture);
const original = new Map(Object.entries(localStorage));
Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
localStorage.setItem(LOCALE_STORAGE_KEY, locale);
localStorage.removeItem(MANUAL_RESETS_KEY);
localStorage.removeItem("fly-island-antigravity-dismissed-accounts");
installSameWindowStorageEvents();
mockWindows("main");
const messages: string[] = [];
function check(ok: unknown, message: string) {
  if (!ok) throw new Error(message);
  messages.push("PASS " + message);
}

const now = Date.now();
const first = { alias: "sample.alpha", id: "agy:" + "a".repeat(64), resetsAt: now + 172_800_000 };
const next = { alias: "sample.beta", id: "agy:" + "b".repeat(64), resetsAt: now + 6_000_000 };
let reading = first;
let fail = false;
const calls: boolean[] = [];
let writes = 0;
window.addEventListener("storage", (event) => { if (event.key === MANUAL_RESETS_KEY) writes++; });
mockIPC((command, args) => {
  if (command !== "read_antigravity_reset") return null;
  calls.push((args as { force: boolean }).force);
  if (fail) return Promise.reject("antigravity:no_week");
  return reading;
}, { shouldMockEvents: true });

function Island({ panel, enabled }: { panel: "antigravity" | "codex" | null; enabled: boolean }) {
  useAntigravityReset(enabled);
  const [all, setAll] = useManualResets();
  return panel && <ManualQuotaIslandPanel source={panel} all={all} onAllChange={setAll} onClose={() => {}} />;
}
const mount = async (panel: "antigravity" | "codex" | null, enabled = false) => {
  await act(async () => {
    root.render(<StrictMode><I18nProvider><Island panel={panel} enabled={enabled} /></I18nProvider></StrictMode>);
  });
  await settle();
};
async function settle() {
  await act(async () => { await withPluginDataLock(() => {}); });
}
const accounts = () => loadManualResets().antigravity ?? [];
const clickRead = async () => {
  await act(async () => fixture.querySelector<HTMLButtonElement>(".manual-quota__reader button")!.click());
  await settle();
};

async function run() {
  await mount("codex");
  check(!calls.length && !fixture.querySelector(".manual-quota__reader"), "other tools never launch agy");
  await mount(null, true);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1700)); });
  await settle();
  check(calls.length === 1 && !calls[0] && accounts()[0]?.resetsAt === first.resetsAt, "island collects once with its panel closed");
  const before = writes;
  await mount("antigravity");
  check(writes === before && fixture.textContent?.includes(first.alias), "mount shows the saved account without rewriting unchanged data");
  check(!fixture.textContent?.includes(t.extend) && !fixture.querySelector("form"), "an automatic account needs no form or seven-day estimate");
  reading = next;
  await clickRead();
  const rows = () => [...fixture.querySelectorAll<HTMLElement>(".manual-quota__item")];
  check(calls[calls.length - 1] && rows().length === 2 && rows()[0].textContent?.includes(next.alias), "manual refresh after login switch retains both, nearest first");
  check(rows().every((row) => row.querySelector(".manual-quota__auto") && row.scrollWidth <= row.clientWidth + 1),
    "weekly countdown and controls fit the island for each account");
  check(fixture.scrollWidth <= fixture.clientWidth + 1 && fixture.textContent?.includes(t.antigravity.title), "compact account panel fits");
  reading = { ...first, resetsAt: now + 600_000 };
  await clickRead();
  check(accounts().length === 2 && rows()[0].textContent?.includes(first.alias), "a changed reset updates the matching account and reorders the list");
  fail = true;
  await clickRead();
  check(accounts().length === 2 && fixture.textContent?.includes(t.antigravity.noWeek), "a missing Gemini week keeps both records");
  fail = false;
  await clickRead();
  check(rows().length === 2 && !fixture.textContent?.includes(t.antigravity.noWeek), "a successful retry clears the transient message");
  for (const [index, name] of ["gamma", "delta"].entries()) {
    reading = { alias: "sample." + name, id: "agy:" + (index ? "d" : "c").repeat(64), resetsAt: now + (index + 1) * 86_400_000 };
    await clickRead();
  }
  const list = fixture.querySelector<HTMLElement>(".manual-quota__list")!;
  check(rows().length === 4 && list.scrollHeight <= list.clientHeight + 1,
    "all four accounts and countdowns are visible without scrolling");
}

run().then(() => {
  document.documentElement.dataset.testResult = "passed";
}).catch((e) => {
  messages.push("FAIL " + String(e));
  document.documentElement.dataset.testResult = "failed";
}).finally(() => {
  document.getElementById("results")!.textContent = messages.join("\n");
  for (const key of Object.keys(localStorage)) if (!original.has(key)) localStorage.removeItem(key);
  for (const [key, value] of original) localStorage.setItem(key, value);
});
