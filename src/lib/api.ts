import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  DEFAULT_PLATFORM_CAPABILITIES,
  normalizePlatformCapabilities,
  setPlatformCapabilities,
  type PlatformCapabilities,
} from "./platformCapabilities.ts";

/** Fetches the host capability manifest from Rust (`system/platform_capabilities.rs`). */
export async function fetchPlatformCapabilities(): Promise<PlatformCapabilities> {
  if (!isTauri()) return DEFAULT_PLATFORM_CAPABILITIES;
  const result = await invoke<PlatformCapabilities>("get_platform_capabilities");
  return normalizePlatformCapabilities(result);
}

/** Loads and caches the host capability manifest during window startup. */
export async function initPlatformCapabilities(): Promise<PlatformCapabilities> {
  try {
    const capabilities = await fetchPlatformCapabilities();
    return setPlatformCapabilities(capabilities);
  } catch (error) {
    console.warn("Failed to load platform capabilities; falling back to defaults", error);
    return setPlatformCapabilities(DEFAULT_PLATFORM_CAPABILITIES);
  }
}
