import { useMemo } from "react";
import type { IslandSettings } from "../appearance/types";
import { isNativePluginSupported } from "../../lib/platformCapabilities";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { useNativePlugins } from "../plugins";
import type { NativeAgentProvider } from "./api";

export type NativeAgentSettings = Pick<IslandSettings, "agentShowCursor" | "agentShowKimiCode" | "agentShowCodeBuddy" | "agentShowHermes" | "agentShowZcode" | "agentShowAntigravity" | "agentShowRelay">;

/** The plugin-market agents and the setting that shows each, in the settings page's order. */
export const NATIVE_AGENTS: readonly { id: NativeAgentProvider; setting: keyof NativeAgentSettings; sessions: boolean; quota: boolean }[] = [
  { id: "cursor", setting: "agentShowCursor", sessions: true, quota: false },
  { id: "kimiCode", setting: "agentShowKimiCode", sessions: true, quota: true },
  { id: "codebuddy", setting: "agentShowCodeBuddy", sessions: true, quota: false },
  { id: "antigravity", setting: "agentShowAntigravity", sessions: true, quota: true },
  { id: "zcode", setting: "agentShowZcode", sessions: false, quota: true },
  { id: "hermes", setting: "agentShowHermes", sessions: true, quota: false },
  { id: "relay", setting: "agentShowRelay", sessions: false, quota: true },
];

/** Which of them the island shows: installed in the plugin market and switched on in settings. */
export function useNativeAgents(settings: NativeAgentSettings): Record<NativeAgentProvider, boolean> {
  const capabilities = usePlatformCapabilities();
  const installed = useNativePlugins();
  const { agentShowCursor, agentShowKimiCode, agentShowCodeBuddy, agentShowHermes, agentShowZcode, agentShowAntigravity, agentShowRelay } = settings;
  return useMemo(() => ({
    cursor: isNativePluginSupported("cursor", capabilities) && installed.cursor && agentShowCursor,
    kimiCode: isNativePluginSupported("kimiCode", capabilities) && installed.kimiCode && agentShowKimiCode,
    codebuddy: isNativePluginSupported("codebuddy", capabilities) && installed.codebuddy && agentShowCodeBuddy,
    antigravity: isNativePluginSupported("antigravity", capabilities) && installed.antigravity && agentShowAntigravity,
    hermes: isNativePluginSupported("hermes", capabilities) && installed.hermes && agentShowHermes,
    zcode: isNativePluginSupported("zcode", capabilities) && installed.zcode && agentShowZcode,
    relay: isNativePluginSupported("relay", capabilities) && installed.relay && agentShowRelay,
  }), [capabilities, installed.cursor, installed.kimiCode, installed.codebuddy, installed.antigravity, installed.hermes, installed.zcode, installed.relay,
    agentShowCursor, agentShowKimiCode, agentShowCodeBuddy, agentShowAntigravity, agentShowHermes, agentShowZcode, agentShowRelay]);
}

/** The ones whose sessions the native side should read, as `list_agent_sessions` takes them. */
export function nativeSessionSources(shown: Record<NativeAgentProvider, boolean>): NativeAgentProvider[] {
  return NATIVE_AGENTS.filter((agent) => agent.sessions && shown[agent.id]).map((agent) => agent.id);
}
