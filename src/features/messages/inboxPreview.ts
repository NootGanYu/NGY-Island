import type { MessagePreview } from "./messagePreview";
import type { OwnedNotification } from "./pluginNotifications";

/** A delayed batch cannot replay items that arrived while previews were blocked. */
export function canShowInbox(arrival: number, alert: number, enabledSince: number | null) {
  return enabledSince !== null && arrival > enabledSince && arrival <= alert;
}

export function currentInboxPreview(held: MessagePreview, items: readonly OwnedNotification[]) {
  return !held.inboxPluginId || items.some(item => item.pluginId === held.inboxPluginId &&
    item.inbox?.alertAt === held.receivedAt && item.inbox.summary === held.body);
}
