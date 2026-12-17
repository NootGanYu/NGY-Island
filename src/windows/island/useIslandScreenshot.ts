import { useEffect, useRef } from "react";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { setNativePluginEnabled, useNativePlugins } from "../../features/plugins/native";
import { configureScreenshotRecording } from "../../features/screenshot/recording/api";
import { configureScreenshotPlugin } from "../../features/screenshot/api";
import { updateScreenshotSettings, useScreenshotSettings } from "../../features/screenshot/useScreenshotSettings";

/** Only the main window reconciles persisted preferences with the native lifecycle. */
export function useIslandScreenshot() {
  const capabilities = usePlatformCapabilities();
  const nativePlugins = useNativePlugins();
  const enabled = capabilities.screenshot && nativePlugins.screenshot;
  const { shortcut, shortcutEnabled, recordingEnabled, recordingShortcut } = useScreenshotSettings();
  const screenshotReady = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    if (!capabilities.screenshot) {
      screenshotReady.current = null;
      return;
    }
    let disposed = false;
    screenshotReady.current = configureScreenshotPlugin(enabled, shortcutEnabled ? shortcut : "")
      .then(() => enabled)
      .catch((error: unknown) => {
        if (!disposed && enabled) {
          updateScreenshotSettings({ shortcutIssue: { shortcut, reason: String(error) } });
          setNativePluginEnabled("screenshot", false);
        }
        return false;
      });
    return () => { disposed = true; };
  }, [capabilities.screenshot, enabled, shortcut, shortcutEnabled]);
  useEffect(() => {
    if (!capabilities.screenRecording) return;
    let disposed = false;
    void screenshotReady.current?.then(async (ready) => {
        if (disposed || !ready) return;
        try {
          await configureScreenshotRecording(recordingEnabled, recordingShortcut);
        } catch {
          if (!disposed) await configureScreenshotRecording(recordingEnabled, "");
        }
      }).catch((error: unknown) => console.error("Could not configure screen recording", error));
    return () => { disposed = true; };
  }, [capabilities.screenRecording, enabled, shortcut, shortcutEnabled, recordingEnabled, recordingShortcut]);
}
