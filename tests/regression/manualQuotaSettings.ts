import { act } from "react";
import { pluginStore, SYNC_INPUT_KEYS } from "../../src/features/sync/storage";
import { mergePluginSnapshots } from "../../src/features/sync/data";
import { TRANSLATIONS, type LocaleCode } from "../../src/i18n";
import { withPluginDataLock } from "../../src/lib/pluginDataLock";

const key = "fly-island-agent-manual-quota-resets";
const records = (): { id: string; alias: string; resetsAt: number; note?: string }[] =>
  JSON.parse(localStorage.getItem(key) ?? "{}").antigravity ?? [];
const click = async (button: HTMLElement) => {
  await act(async () => {
    button.click();
    await withPluginDataLock(() => {});
  });
};
const dialog = () => document.querySelector<HTMLDialogElement>("dialog[open]")!;
function action(label: string, root: Element = dialog()) {
  const found = [...root.querySelectorAll("button")].find((button) => button.textContent === label);
  if (!found) throw new Error(`Missing manual account action: ${label}`);
  return found;
}
async function fill(name: string, value: string) {
  const input = dialog().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

export async function checkManualEditor(row: HTMLElement, locale: LocaleCode, check: (condition: unknown, message: string) => void) {
  const t = TRANSLATIONS[locale].settings.agent.tools.manual;
  const summary = () => row.querySelector(".settings-row__description")?.textContent ?? "";
  const open = () => click(row.querySelector("button")!);
  await open();
  await click(action(t.add));
  const save = () => action(t.save);
  await fill("alias", "  ");
  await fill("resetsAt", "20310506080942");
  check(dialog().querySelector<HTMLInputElement>("[name=resetsAt]")?.value === "2031/05/06 08:09:42", "Digits auto-format into YYYY/MM/DD HH:mm:ss");
  check(save().disabled && dialog().textContent?.includes(t.aliasRequired) && records().length === 0, "Blank alias is rejected with guidance");
  await fill("alias", "  Studio  ");
  await fill("resetsAt", "20310506");
  check(save().disabled && dialog().textContent?.includes(t.timeRequired) && records().length === 0, "Incomplete date/time is rejected with guidance");
  await fill("resetsAt", "20310506080942");
  await fill("note", "备用");
  await click(save());
  const first = records()[0];
  check(document.querySelector("#quota-probe .agent-quota__agent--antigravity .quota-rings__badge")?.textContent === "1",
    "An embedded save immediately updates the existing ring in the same window");
  check(first?.id && first.alias === "Studio" && first.resetsAt === new Date(2031, 4, 6, 8, 9, 42).getTime() && first.note === "备用"
    && summary().includes("08:09:42") && dialog().textContent?.includes("Studio"), "Save persists the trimmed alias, local second and note and refreshes the summary");
  const store = await pluginStore(() => false);
  const initial = store.capture();
  const saved = initial.preferences.manualQuotaResets?.records.antigravity?.[0];
  check(SYNC_INPUT_KEYS.has(key) && saved?.id === first.id && saved.resetsAt === first.resetsAt && saved.note === first.note,
    "The plugin sync snapshot includes the account saved in the editor and listens for changes");
  await click(action(TRANSLATIONS[locale].common.close));
  await open();
  await click(action(t.edit));
  check(dialog().querySelector<HTMLInputElement>("[name=note]")?.value === "备用", "Reopening loads the note");
  await fill("alias", "Lab");
  await fill("resetsAt", "20901107172405");
  await fill("note", "");
  await click(save());
  const edited = records()[0];
  check(records().length === 1 && edited.id === first.id && edited.alias === "Lab" && !edited.note
    && edited.resetsAt === new Date(2090, 10, 7, 17, 24, 5).getTime(), "Edit preserves identity, replaces the date/time and clears the note");
  await click(action(t.extend));
  check(records()[0].resetsAt === edited.resetsAt + 604800000, "+7 days saves the future reset immediately");
  await click(action(t.add));
  await fill("alias", "Test");
  await fill("resetsAt", "20200102030400");
  await click(save());
  const item = (name: string) => [...dialog().querySelectorAll(".manual-quota__item")].find((node) => node.textContent?.includes(name))!;
  check(records().length === 2 && item("Test") && item("Lab") && summary().includes("17:24:05"), "Several accounts share one summary with the next reset");
  const before = Date.now();
  await click(action(t.extend, item("Test")));
  const updated = records().find((account) => account.alias === "Test")!;
  check(updated.resetsAt >= before + 604800000 && updated.resetsAt <= Date.now() + 604800000,
    "+7 days starts at click time on an expired record");
  check(dialog().scrollWidth <= dialog().clientWidth + 1, "Manual account list fits the settings dialog");
  await click(action(t.delete, item("Lab")));
  check(records().length === 2, "First delete only requests confirmation");
  await click(action(t.cancel, item("Lab")));
  check(records().length === 2 && !dialog().textContent?.includes(t.confirmDelete), "Cancelling the deletion keeps both accounts");
  for (const name of ["Test", "Lab"]) {
    await click(action(t.delete, item(name)));
    await click(action(t.confirmDelete, item(name)));
  }
  check(!records().length && summary() === t.empty, "Confirmed deletion of the last record restores the empty state");
  // The account can be removed before the very first upload finishes and saves a baseline.
  const cleared = store.capture();
  const merged = mergePluginSnapshots(initial, cleared, initial).data;
  check(merged.preferences.manualQuotaResets?.removed.antigravity?.includes(first.id),
    "Removing the last account propagates its deletion");
  await act(async () => {
    check(await store.apply(initial, cleared) === "saved", "A downloaded manual account is written to local storage");
  });
  check(item("Studio") && summary().includes("08:09:42")
    && document.querySelector("#quota-probe .agent-quota__agent--antigravity .quota-rings__badge")?.textContent === "1",
    "A download updates the open account list, settings summary and ring together");
  await click(action(t.edit));
  await fill("alias", "Old draft");
  await act(async () => {
    const current = store.capture(initial);
    check(await store.apply(merged, current) === "saved", "Remote removal clears the final record");
  });
  await click(save());
  check(!records().length && summary() === t.empty && dialog().textContent?.includes(t.saveFailed)
    && !document.querySelector("#quota-probe .agent-quota__agent--antigravity .quota-rings__badge"),
    "A stale editor cannot resurrect a remotely deleted account");
  await click(action(t.cancel));
  await click(action(t.add));
  const input = dialog().querySelector("input")!;
  let escapedWindow = false;
  const onEscape = () => { escapedWindow = true; };
  window.addEventListener("keydown", onEscape);
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    // Untrusted key events do not run the browser's native dialog cancel step.
    dialog().dispatchEvent(new Event("cancel", { cancelable: true }));
  });
  window.removeEventListener("keydown", onEscape);
  check(!escapedWindow && !dialog() && row.isConnected && records().length === 0, "Escape in the editor never dismisses settings or saves the draft");
}
