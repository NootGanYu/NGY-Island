import type { IslandSettings } from "../../features/appearance/types";
import { DianguanjiaSettings } from "../../features/dianguanjia";
import { openSettingsWindow } from "./api";
import type { RequestPanelPreview } from "./panelPreview";

/** The standalone settings destination declared by the Dianguanjia plugin. */
export function DianguanjiaSettingsPage({
  settings,
  onSettingsChange,
  onPreview,
}: {
  settings: IslandSettings;
  onSettingsChange: (settings: IslandSettings | ((current: IslandSettings) => IslandSettings)) => void;
  onPreview: RequestPanelPreview;
}) {
  const showInCollapsed = !settings.collapsedHidden.includes("dianguanjia");
  const handleShowInCollapsedChange = (show: boolean) => {
    onSettingsChange((current) => {
      const hidden = current.collapsedHidden.filter((slot) => slot !== "dianguanjia");
      return { ...current, collapsedHidden: show ? hidden : [...hidden, "dianguanjia"] };
    });
    onPreview(show ? "dianguanjia" : "collapsed");
  };
  return (
    <DianguanjiaSettings
      showInCollapsed={showInCollapsed}
      onShowInCollapsedChange={handleShowInCollapsedChange}
      onOpenSyncSettings={() => void openSettingsWindow("plugin:sync")}
    />
  );
}
