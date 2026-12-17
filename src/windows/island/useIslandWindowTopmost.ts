import { useEffect } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { useNativePlugins } from "../../features/plugins/native";
import { configureWindowTopmost } from "../../features/window-topmost/api";
import { useWindowTopmostPreferences } from "../../features/window-topmost/preferences";

export function useIslandWindowTopmost() {
  const capabilities = usePlatformCapabilities();
  const nativePlugins = useNativePlugins();
  const enabled = capabilities.windowTopmost && nativePlugins["window-topmost"];
  const preferences = useWindowTopmostPreferences();
  useEffect(() => {
    if (!isTauri() || !capabilities.windowTopmost) return;
    void configureWindowTopmost(enabled, preferences).catch((error: unknown) => {
      console.warn("Could not configure Always On Top", error);
    });
  }, [capabilities.windowTopmost, enabled, preferences]);
}
