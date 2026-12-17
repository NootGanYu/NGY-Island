import { useEffect } from "react";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { getCaptured, listenCaptureChanged } from "./api";
import { playCaptureSound } from "./captureSound";

export function useNotificationCapture() {
  const supported = usePlatformCapabilities().notificationCapture;
  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    let off: (() => void) | undefined;
    let newestAt = Date.now();
    const load = async () => {
      const [newest] = await getCaptured(false);
      if (cancelled || !newest || newest.createdAt <= newestAt) return;
      newestAt = newest.createdAt;
      if (Date.now() - newest.createdAt < 5_000) void playCaptureSound(newest.appId);
    };
    void listenCaptureChanged(() => { void load().catch(() => {}); }).then((unlisten) => {
      if (cancelled) unlisten();
      else off = unlisten;
    }).catch(() => {});
    return () => { cancelled = true; off?.(); };
  }, [supported]);
}
