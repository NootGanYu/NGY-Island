import { useEffect, useMemo, useState } from "react";
import { usePlugins, type PluginInbox, type PluginNotification } from "../plugins";
import type { MessagePreview } from "./messagePreview";
import { inboxQuietThrough, recordInboxQuiet } from "./storage.ts";
import { canShowInbox } from "./inboxPreview.ts";
import { isBatteryReceiptNotice } from "./pluginNoticeReceipt";

export type OwnedNotification = PluginNotification & { pluginId: string; inbox?: PluginInbox };
export function usePluginNotifications(): OwnedNotification[] {
  const snapshot = usePlugins();
  return useMemo(() => Object.entries(snapshot.live)
    .flatMap(([id, live]) => snapshot.registry.installed[id]?.enabled && live.status === "running"
      ? live.notifications.map((notice) => ({ ...notice, pluginId: id, inbox: live.inbox })) : [])
    .sort((a, b) => b.receivedAt - a.receivedAt), [snapshot]);
}
export function usePluginPreview(items: readonly OwnedNotification[], enabled: boolean, seconds = 8, allowInbox = true, muted = false): MessagePreview | null {
  // Inbox snapshots describe active rows. Only the publisher's summary can trigger a preview.
  let newest: OwnedNotification | undefined;
  let timestamp = 0;
  for (const notice of items) {
    const arrival = notice.inbox?.alertAt ?? notice.receivedAt;
    if (arrival > timestamp && !isBatteryReceiptNotice(notice)) { newest = notice; timestamp = arrival; }
  }
  const [expired, setExpired] = useState(0);
  const [enabledSince, setEnabledSince] = useState<number | null>(() => allowInbox ? inboxQuietThrough(Date.now()) : null);
  useEffect(() => { recordInboxQuiet(muted, Date.now()); }, [muted]);
  if (allowInbox !== (enabledSince !== null)) setEnabledSince(allowInbox ? Date.now() : null);
  useEffect(() => {
    if (timestamp <= 0) return;
    const timer = window.setTimeout(() => setExpired(timestamp), Math.max(0, timestamp + seconds * 1000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [seconds, timestamp]);
  if (!enabled || !newest || timestamp <= expired || timestamp <= Date.now() - seconds * 1000) return null;
  if (newest.inbox) {
    const origin = newest.inbox.alertOrigin || timestamp;
    if (!allowInbox || !canShowInbox(origin, timestamp, enabledSince)) return null;
    return { source: "plugin", inboxPluginId: newest.pluginId, title: newest.appName, body: newest.inbox.summary, receivedAt: timestamp };
  }
  return { source: "plugin", title: newest.title || newest.appName, body: newest.body, receivedAt: timestamp };
}
