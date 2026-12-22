import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  NATIVE_PLUGINS, setNativePluginEnabled, setNativePluginInstalled, useNativePluginStates, type NativePluginId,
} from "../../features/plugins";
import { NATIVE_AGENTS } from "../../features/agent-status/nativeAgents";
import { OFFICE_SOURCES } from "../../features/messages/messagePreview";
import { useOfficeImEnabled } from "../../features/messages/office-im/useOfficeIm";
import type { IslandSettings } from "../../features/appearance/types";
import { setCenteredClockSettings, DEFAULT_CENTERED_CLOCK_SETTINGS } from "../../features/centered-clock";
import { configureWindowTopmost } from "../../features/window-topmost/api";
import { loadWindowTopmostPreferences } from "../../features/window-topmost/storage";
import { configureScreenshotPlugin } from "../../features/screenshot/api";
import { updateScreenshotSettings } from "../../features/screenshot/useScreenshotSettings";
import { loadScreenshotSettings } from "../../features/screenshot/storage";
import { setClockWeatherSettings } from "../../features/weather";
import { COMING_SOON_MARKET_IDS, isNativePluginId, MARKET_PACKAGES, PACKAGED_MARKET_PLUGINS, type PackagedMarketId } from "../../features/plugins/native/catalog";
import { NativePluginIcon } from "../../features/plugins/native";
import type { PlacedPlugin } from "../../features/plugins/placement.ts";
import { usePlacedPlugins } from "../../features/plugins/usePlacedPlugins";
import { usePluginUpdates } from "../../features/plugins/usePluginUpdates";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { installPlugin, setPluginEnabled, uninstallPlugin } from "../../features/plugins/api";
import { pluginFailureCode, type PluginFailure } from "../../features/plugins/errors";
import { refreshPlugins, usePlugins } from "../../features/plugins/usePlugins";
import { clearPluginJob, runPluginJob, usePluginJobs } from "../../features/plugins/usePluginJobs";
import { isJobActive } from "../../features/plugins/jobs.ts";
import { listedMarketCards, orderMarketCards } from "../../features/plugins/marketOrder.ts";
import { TRANSLATIONS, useTranslation } from "../../i18n";
import { isNativePluginSupported, isPackagedPluginSupported } from "../../lib/platformCapabilities";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { PluginMarketCard } from "./PluginMarketCard";
import { filterPluginCards, pluginSearchKeywords } from "./pluginMarketSearch.ts";
import { useLegacySettingsUi } from "./legacyUi";
import "./PluginMarket.css";

const TOPMOST_SETTINGS = { id: "window-topmost", native: "window-topmost", category: "plugin:window-topmost", actionsCategory: "plugin:window-topmost", standalone: true } as const;

// Place core utility plugins before message sources, and keep AI Agent plugins at the end.
const UTILITY_ORDER: readonly string[] = [
  "clockWeather", "calendarMarks", "goldPrice", "bookkeeping", "projects", "sync",
  "screenshot", "window-topmost", "offWorkCountdown", "battery", "externalStorage",
  "appleMusicLyrics", "device-battery", "eye-care", "wireless-battery",
];
const MESSAGE_ORDER: readonly string[] = ["dingtalk", "feishu", "wecom", "telegram"];
const AGENT_ORDER: readonly string[] = [
  "cursor", "kimiCode", "codebuddy", "antigravity", "zcode", "hermes", "relay",
  "minimax", "doubao-sessions",
];
const MARKET_ORDER: readonly string[] = [...UTILITY_ORDER, ...MESSAGE_ORDER, ...AGENT_ORDER];
const ALL_MARKET_CARDS = [...NATIVE_PLUGINS, ...PACKAGED_MARKET_PLUGINS];
const MARKET_CARDS = [
  ...MARKET_ORDER.flatMap((id) => ALL_MARKET_CARDS.filter((item) => item.id === id)),
  ...ALL_MARKET_CARDS.filter((item) => !MARKET_ORDER.includes(item.id)),
];

function marketGroupRank(id: string): number {
  if (AGENT_ORDER.includes(id)) return 2;
  if (MESSAGE_ORDER.includes(id)) return 1;
  return 0;
}

type PluginMarketProps = {
  leading?: ReactNode;
  children?: ReactNode;
  searchQuery?: string;
  settings: IslandSettings;
  onSettingsChange: (settings: IslandSettings) => void;
  /** Goes to the page, and group, a plugin's settings were placed on. */
  onOpenSettings: (plugin: PlacedPlugin) => void;
};

/**
 * The built-in plugins as compact cards: basic features first, utility and message plugins next,
 * and AI Agent plugins last. Within each tier, installed cards stay ahead of uninstalled ones.
 */
export function PluginMarket({ settings, onSettingsChange, onOpenSettings, leading, children, searchQuery = "" }: PluginMarketProps) {
  const capabilities = usePlatformCapabilities();
  const classic = useLegacySettingsUi();
  const text = useTranslation().settings.plugins;
  const t = text.market;
  const placed = usePlacedPlugins();
  const updates = usePluginUpdates();
  const { installed, enabled } = useNativePluginStates();
  const { registry, live } = usePlugins();
  const jobs = usePluginJobs();
  const [switching, setSwitching] = useState<PackagedMarketId | null>(null);
  const [error, setError] = useState<{ id: PackagedMarketId; code?: PluginFailure } | null>(null);
  const switchPackage = async (id: PackagedMarketId, checked: boolean) => {
    if (switching) return;
    setSwitching(id);
    setError(null);
    clearPluginJob(id);
    try { await setPluginEnabled(id, checked); }
    catch (failure) {
      setError({ id, code: pluginFailureCode(failure) });
    } finally {
      await refreshPlugins();
      setSwitching(null);
    }
  };
  const changePackage = (id: PackagedMarketId, remove: boolean) => {
    setError(null);
    void runPluginJob(id, remove ? "uninstalling" : "downloading", () => remove ? uninstallPlugin(id) : installPlugin(id, true));
  };
  // Updating keeps the plugin as it is: switched on or off.
  const updatePackage = (id: PackagedMarketId) => {
    setError(null);
    void runPluginJob(id, "downloading", () => installPlugin(id));
  };
  const [, setOfficeEnabled] = useOfficeImEnabled();
  // Installing is asking for it: its own switch (Messages / Agent settings) goes on with it. A switch
  // left off from before, or turned off and forgotten, kept an installed plugin off the island
  // with nothing there to say why (2026-11-19, owner: 钉钉装好后岛上没有).
  const install = (id: NativePluginId) => {
    if (id === "centeredClock") setCenteredClockSettings(DEFAULT_CENTERED_CLOCK_SETTINGS);
    if (id === "appleMusicLyrics") onSettingsChange({ ...settings, lyricsAppleMusic: true });
    if (id === "clockWeather") setClockWeatherSettings({ showClock: true, showWeather: true });
    const office = OFFICE_SOURCES.find((source) => source === id);
    if (office) setOfficeEnabled(office, true);
    const agent = NATIVE_AGENTS.find((item) => item.id === id);
    if (agent) {
      // Its quota ring too, like the built-in agents' rings that start ticked.
      const ring = agent.id === "kimiCode" || agent.id === "zcode" || agent.id === "antigravity" || agent.id === "relay" ? agent.id : null;
      const quota = ring !== null && !settings.agentQuotaSources.includes(ring);
      if (!settings[agent.setting] || quota) {
        onSettingsChange({ ...settings, [agent.setting]: true, ...(quota ? { agentQuotaSources: [...settings.agentQuotaSources, ring] } : {}) });
      }
    }
    setNativePluginInstalled(id, true);
    if (id === "window-topmost") {
      onOpenSettings(TOPMOST_SETTINGS);
    }
    if (id === "screenshot") {
      const config = loadScreenshotSettings();
      void configureScreenshotPlugin(true, config.shortcutEnabled ? config.shortcut : "").catch((error: unknown) => {
        setNativePluginEnabled("screenshot", false);
        updateScreenshotSettings({ shortcutIssue: { shortcut: config.shortcut, reason: String(error) } });
        const target = { id, native: id, category: "screenshot", actionsCategory: "screenshot", standalone: true } as const;
        onOpenSettings(target);
      });
    }
  };
  const packagesInstalled = PACKAGED_MARKET_PLUGINS.filter(({ id }) => registry.installed[id]?.development === false);
  const newVersion = (id: string) => {
    const published = updates.versions?.[id];
    const current = registry.installed[id];
    return published && current && !current.development && published !== current.manifest.version ? published : undefined;
  };
  const isCardInstalled = (id: (typeof MARKET_CARDS)[number]["id"]) =>
    isNativePluginId(id) ? installed[id] : registry.installed[id]?.development === false;
  // The order as last drawn, so a card with a running job can keep its place.
  const [shown, setShown] = useState<readonly string[]>([]);
  const activeIds = new Set(Object.values(jobs).filter(isJobActive).map((job) => job.id));
  const supportedCards = MARKET_CARDS.filter(({ id }) =>
    isNativePluginId(id) ? isNativePluginSupported(id, capabilities) : isPackagedPluginSupported(id, capabilities));
  const listedCards = listedMarketCards(supportedCards, isCardInstalled);
  const cards = [0, 1, 2].flatMap((rank) => {
    const group = listedCards.filter((card) => marketGroupRank(card.id) === rank);
    const groupIds = new Set<string>(group.map((card) => card.id));
    return orderMarketCards(group, isCardInstalled, activeIds, shown.filter((id) => groupIds.has(id)));
  });
  // Moving an installed card to the front must not drag the settings page back to the top.
  const sectionRef = useRef<HTMLElement>(null);
  const scrollTop = useRef(0);
  const order = cards.map(({ id }) => id).join();
  const previousOrder = useRef("");
  useEffect(() => {
    const panel = sectionRef.current?.closest<HTMLElement>(".editor-panel");
    if (!panel) return;
    scrollTop.current = panel.scrollTop;
    const remember = () => { scrollTop.current = panel.scrollTop; };
    panel.addEventListener("scroll", remember, { passive: true });
    return () => panel.removeEventListener("scroll", remember);
  }, []);
  useLayoutEffect(() => {
    const panel = sectionRef.current?.closest<HTMLElement>(".editor-panel");
    if (panel && previousOrder.current && previousOrder.current !== order) panel.scrollTop = scrollTop.current;
    previousOrder.current = order;
  }, [order]);
  if (order !== shown.join()) setShown(cards.map(({ id }) => id));
  const searchableFor = (id: (typeof MARKET_CARDS)[number]["id"], authors: (typeof MARKET_CARDS)[number]["authors"]) => ({
    name: t.items[id].name,
    description: t.items[id].description,
    zhName: TRANSLATIONS["zh-CN"].settings.plugins.market.items[id].name,
    enName: TRANSLATIONS.en.settings.plugins.market.items[id].name,
    authors,
  });
  const visibleCards = filterPluginCards(cards, ({ id, authors }) => searchableFor(id, authors), searchQuery);
  return <section ref={sectionRef} className={classic ? "plugin-market plugin-market--classic" : "plugin-market"} aria-label={t.title}>
    <header className="plugin-market__header">
      <p className="plugin-market__hint">{t.hint}</p>
      {packagesInstalled.length > 0 && <p className="plugin-market__updates" role="status">
        <SettingsLinkButton disabled={updates.checking} onClick={() => { void updates.check(); }}>{text.checkUpdate}</SettingsLinkButton>
        {updates.failure ? <span>{t.failure[updates.failure]}</span>
          : updates.versions && !packagesInstalled.some(({ id }) => newVersion(id)) && <span>{t.upToDate}</span>}
      </p>}
    </header>
    <ul className="plugin-market__grid">
      {leading}
      {visibleCards.map(({ id, accent, authors }) => {
        const item = t.items[id];
        const keywords = pluginSearchKeywords(searchableFor(id, authors));
        const isNative = isNativePluginId(id);
        const p = registry.installed[id];
        const isInstalled = isCardInstalled(id);
        const isEnabled = isNative ? enabled[id] : isInstalled && p?.enabled === true;
        const inDevelopment = !isNative && !isInstalled && !MARKET_PACKAGES.some((plugin) => plugin.id === id);
        const comingSoon = !isNative && !isInstalled && COMING_SOON_MARKET_IDS.includes(id);
        const status = live[id]?.status;
        const job = isNative ? undefined : jobs[id];
        // A disabled screenshot with an occupied shortcut still needs its repair actions.
        const target = placed.find((plugin) => plugin.id === id) ?? (id === "screenshot" && isInstalled
          ? { id, native: id, category: "screenshot", actionsCategory: "screenshot", standalone: true } as const : undefined);
        const version = newVersion(id);
        const failure = job?.phase === "failed" ? pluginFailureCode(job.error) : error?.id === id ? error.code : undefined;
        const failed = job?.phase === "failed" || error?.id === id;
        const reason = failed ? (failure ? t.failure[failure] : t.operationFailed(item.name))
          : !isNative && isEnabled && (status === "failed" || status === "restarting") ? t.failure.plugin_start_failed : null;
        const toggle = (checked: boolean) => {
          if (isNative) {
            setNativePluginEnabled(id, checked);
            if (id === "window-topmost") {
              const preferences = loadWindowTopmostPreferences();
              if (checked && !preferences.shortcut) onOpenSettings(TOPMOST_SETTINGS);
              void configureWindowTopmost(checked, preferences).catch(() => {
                if (checked) onOpenSettings(TOPMOST_SETTINGS);
                else { setNativePluginEnabled(id, true); onOpenSettings(TOPMOST_SETTINGS); }
              });
            }
          } else void switchPackage(id, checked);
        };
        const changeInstallation = () => {
          // The click can reorder cards before the browser delivers the last scroll event.
          const panel = sectionRef.current?.closest<HTMLElement>(".editor-panel");
          if (panel) scrollTop.current = panel.scrollTop;
          if (!isNative) changePackage(id, isInstalled);
          else if (isInstalled) setNativePluginInstalled(id, false);
          else install(id);
        };
        return <PluginMarketCard classic={classic} key={id} name={item.name} description={item.description} accent={accent} authors={authors}
          searchId={`plugin-card:${id}`} searchLabels={keywords}
          icon={<NativePluginIcon id={id} classic={classic} size={36} className="plugin-card__tile" />}
          onOpenSettings={target && isInstalled ? () => onOpenSettings(target) : undefined}
          update={!isNative && version ? { version, onUpdate: () => updatePackage(id) } : undefined}
          installed={isInstalled} enabled={isEnabled} inDevelopment={inDevelopment} comingSoon={comingSoon}
          job={!comingSoon && isJobActive(job) ? job : undefined} switching={!isNative && switching === id}
          reason={comingSoon ? null : reason}
          onRetry={!comingSoon && !isNative && job?.phase === "failed" ? () => changePackage(id, job.error === "plugin_uninstall_failed") : undefined}
          onToggle={toggle} onChangeInstallation={changeInstallation} />;
      })}
      {children}
    </ul>
    <p className="plugin-market__empty" role="status">{t.searchEmpty}</p>
  </section>;
}
