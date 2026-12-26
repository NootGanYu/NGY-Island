import { useEffect } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { withPluginDataLock } from "../../lib/pluginDataLock";
import { loadSyncBaseline } from "../todo-sync";
import { readAntigravityReset } from "./api";
import { storeAntigravityReset } from "./storage";

const ACCOUNT_CHECK_MS = 3 * 60_000;

/** Never hold the cross-window write lock while the CLI is running. */
export async function refreshAntigravityReset(force: boolean, cancelled: () => boolean) {
  const reading = await readAntigravityReset(force);
  if (!reading || cancelled()) return null;
  return withPluginDataLock(() => {
    if (cancelled() || reading.resetsAt <= Date.now()) return null;
    return storeAntigravityReset(reading, force, () =>
      loadSyncBaseline()?.snapshot.plugins?.preferences.manualQuotaResets?.removed.antigravity ?? []);
  });
}

/** Only the island schedules reads. Closing the quota panel does not stop account tracking. */
export function useAntigravityReset(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !isTauri()) return;
    let stopped = false;
    const check = () => {
      // Unavailable or signed out: leave the last verified weekly resets in place.
      void refreshAntigravityReset(false, () => stopped).catch(() => {});
    };
    const first = window.setTimeout(check, 1_500);
    const timer = window.setInterval(check, ACCOUNT_CHECK_MS);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [enabled]);
}
