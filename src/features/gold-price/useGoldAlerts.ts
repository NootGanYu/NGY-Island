import { useSyncExternalStore } from "react";
import { loadGoldAlerts, subscribeGoldAlerts } from "./storage";

export function useGoldAlerts() {
  return useSyncExternalStore(subscribeGoldAlerts, loadGoldAlerts);
}
