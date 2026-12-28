import { createContext, useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  accountKeyFor, loadTodoSyncEnabled, todoSyncMobileDevices, todoSyncStatus,
  TODO_SYNC_SESSION_EVENT, TODO_SYNC_SETTING_CHANGED_EVENT, TODO_SYNC_STATE_CHANGED_EVENT,
  type MobileDevicesEnvelope,
} from "../todo-sync";

export const PhoneReminders = createContext<{
  snapshot: MobileDevicesEnvelope | null;
  edit?: (id: string, time: string, scheduledDate?: string) => void;
}>({ snapshot: null });

export function usePhoneReminders() {
  const container = useRef<HTMLElement>(null);
  const [snapshot, setSnapshot] = useState<MobileDevicesEnvelope | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let ticket = 0;
    let timer: number | undefined;
    const refresh = async () => {
      window.clearTimeout(timer);
      const seq = ++ticket;
      if (!loadTodoSyncEnabled()) { setSnapshot(null); return; }
      if (document.hidden || !container.current?.getClientRects().length ||
          container.current.closest(".island--collapsed")) return;
      timer = window.setTimeout(refresh, 30_000);
      try {
        const session = await todoSyncStatus();
        if (seq !== ticket) return;
        if (!session) { setSnapshot(null); return; }
        const data = await todoSyncMobileDevices(accountKeyFor(session.serverUrl, session.userId));
        if (seq === ticket) setSnapshot(data);
      } catch {
        if (seq === ticket) setSnapshot(null);
      }
    };
    const reset = () => { setSnapshot(null); void refresh(); };
    const observer = new IntersectionObserver(() => void refresh());
    if (container.current) observer.observe(container.current);
    window.addEventListener(TODO_SYNC_SESSION_EVENT, reset);
    window.addEventListener(TODO_SYNC_SETTING_CHANGED_EVENT, reset);
    window.addEventListener(TODO_SYNC_STATE_CHANGED_EVENT, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      ticket++;
      observer.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener(TODO_SYNC_SESSION_EVENT, reset);
      window.removeEventListener(TODO_SYNC_SETTING_CHANGED_EVENT, reset);
      window.removeEventListener(TODO_SYNC_STATE_CHANGED_EVENT, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return { container, snapshot };
}
