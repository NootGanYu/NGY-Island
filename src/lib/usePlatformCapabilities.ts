import { useSyncExternalStore } from "react";
import {
  getPlatformCapabilities,
  subscribePlatformCapabilities,
  type PlatformCapabilities,
} from "./platformCapabilities.ts";

/** Reactive view of the cached host platform capability manifest. */
export function usePlatformCapabilities(): PlatformCapabilities {
  return useSyncExternalStore(
    subscribePlatformCapabilities,
    getPlatformCapabilities,
    getPlatformCapabilities,
  );
}
