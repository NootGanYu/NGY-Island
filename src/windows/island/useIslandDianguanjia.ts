import { useCallback, useEffect, useState } from "react";
import type { IslandSettings } from "../../features/appearance/types";
import {
  countUnreadEvents,
  isImportantEvent,
  pendingDianguanjiaCount,
  useDianguanjia,
  type DianguanjiaEvent,
  type DianguanjiaSubTab,
} from "../../features/dianguanjia";
import { canPreviewNotice } from "./noticeRules";
import type { IslandMode, IslandPage } from "./types";
import type { IslandModeReason } from "./diagnosticMode";

type UseIslandDianguanjiaOptions = {
  settings: IslandSettings;
  mode: IslandMode;
  isTucked: boolean;
  quiet: boolean;
  previewSample: boolean;
  openIslandPage: (page: IslandPage, reason?: IslandModeReason) => void;
};

/**
 * Wires the Dianguanjia built-in plugin into the main island window: SSE lifecycle,
 * Overview/Reminders sub-tab, and live-event collapsed preview timer respecting DND.
 */
export function useIslandDianguanjia({
  settings,
  mode,
  isTucked,
  quiet,
  previewSample,
  openIslandPage,
}: UseIslandDianguanjiaOptions) {
  const [subTab, setSubTab] = useState<DianguanjiaSubTab>("overview");
  const [livePreview, setLivePreview] = useState<DianguanjiaEvent | null>(null);
  const canPreview = !settings.collapsedHidden.includes("dianguanjia") && canPreviewNotice(settings, quiet, mode, isTucked);

  const handleLiveAlert = useCallback(
    (event: DianguanjiaEvent) => {
      if (!canPreview) return;
      setLivePreview(event);
    },
    [canPreview],
  );

  const controller = useDianguanjia({
    manageLifecycle: true,
    onLiveAlert: handleLiveAlert,
  });

  // Only count while a live alert is visible. Resolving/reading an alert updates the
  // number without extending the timeout, even if more panel snapshots arrive.
  const visible = controller.installed && canPreview;
  const count = visible && livePreview && controller.snapshot.enabled
    ? countUnreadEvents(controller.snapshot.events.filter(isImportantEvent), controller.readIds)
    : 0;
  const alert = count > 0 && livePreview ? { count, level: livePreview.level }
    : visible && previewSample ? { count: null, level: "warning" as const } : null;

  const hasAlerts = count > 0;
  useEffect(() => {
    if (!livePreview) return;
    if (!hasAlerts) {
      setLivePreview(null);
      return;
    }
    const timer = window.setTimeout(() => setLivePreview(null), 1000);
    return () => window.clearTimeout(timer);
  }, [livePreview, hasAlerts]);

  const openReminders = useCallback(() => {
    setLivePreview(null);
    setSubTab("reminders");
    openIslandPage("dianguanjia", "plugin_alert");
  }, [openIslandPage]);

  const { installed, snapshot, expired } = controller;
  const pendingCount = pendingDianguanjiaCount(installed, snapshot.status, snapshot.panel, expired);

  return {
    controller,
    subTab,
    setSubTab,
    alert,
    openReminders,
    pendingCount,
  };
}

export type IslandDianguanjia = ReturnType<typeof useIslandDianguanjia>;
