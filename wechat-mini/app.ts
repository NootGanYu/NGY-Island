import { startForegroundSync, stopForegroundSync } from "./services/sync";

App({
  onShow() {
    startForegroundSync();
  },
  onHide() {
    stopForegroundSync();
  },
});
