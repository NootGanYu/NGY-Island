import { useCallback, useEffect, useState } from "react";
import type { IslandSettings } from "../../features/appearance/types";
import {
  pendingDianguanjiaCount,
  useDianguanjia,
  type DianguanjiaEvent,
  type DianguanjiaSubTab,
} from "../../features/dianguanjia";
import { canPreviewNotice, previewSecondsFor } from "./noticeRules";
import type { IslandMode, IslandPage } from "./types";
import type { IslandModeReason } from "./diagnosticMode";

type UseIslandDianguanjiaOptions = {
  settings: IslandSettings;
  mode: IslandMode;
  isTucked: boolean;
  quiet: boolean;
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
  openIslandPage,
}: UseIslandDianguanjiaOptions) {
  const [subTab, setSubTab] = useState<DianguanjiaSubTab>("overview");
  const [livePreview, setLivePreview] = useState<DianguanjiaEvent | null>(null);
  const canPreview = canPreviewNotice(settings, quiet, mode, isTucked);
  const previewSeconds = previewSecondsFor(settings, quiet);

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

  useEffect(() => {
    if (!controller.installed || mode === "expanded" || !canPreview) {
      setLivePreview(null);
    }
  }, [controller.installed, mode, canPreview]);

  useEffect(() => {
    if (!livePreview) return;
    const timer = window.setTimeout(() => setLivePreview(null), previewSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [livePreview, previewSeconds]);

  const dismissPreview = useCallback(() => setLivePreview(null), []);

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
    alert: livePreview,
    dismissPreview,
    openReminders,
    pendingCount,
  };
}

export type IslandDianguanjia = ReturnType<typeof useIslandDianguanjia>;
