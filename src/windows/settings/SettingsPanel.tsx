import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { AppearanceSettingsPage } from "./AppearanceSettingsPage";
import { DEFAULT_SETTINGS_CATEGORY, settingsGroups, type SettingsCategory } from "./categories";
import { GeneralSettingsPage } from "./GeneralSettingsPage";
import { AgentSettingsPage } from "./AgentSettingsPage";
import { ClipboardSettingsPage } from "./ClipboardSettingsPage";
import { LayoutEditor } from "./LayoutEditor";
import { MusicSettingsPage } from "./MusicSettingsPage";
import { MessagesSettingsPage } from "./MessagesSettingsPage";
import { useLegacySettingsUi } from "./legacyUi";
import { BasicPluginCards } from "./BasicPluginCards";
import { PluginsSettingsPage } from "./PluginsSettingsPage";
import { DeviceBatterySettings } from "../../features/device-battery/DeviceBatterySettings";
import { standalonePages } from "../../features/plugins/placement.ts";
import { usePlacedPlugins } from "../../features/plugins/usePlacedPlugins";
import { PluginPageGroups } from "./PluginSettingsGroup";
import { useAvailableCategory, useOpenPluginSettings } from "./usePluginPageNavigation";
import { ClockWeatherSettingsPage } from "./ClockWeatherSettingsPage";
import { CenteredClockSettingsPage } from "./CenteredClockSettingsPage";
import { WindowTopmostSettingsPage } from "./WindowTopmostSettingsPage";
import { ScreenshotPluginSettings } from "./ScreenshotPluginSettings";
import { OffWorkCountdownSettingsPage } from "./OffWorkCountdownSettingsPage";
import { BookkeepingSettingsPage } from "./BookkeepingSettingsPage";
import { DianguanjiaSettingsPage } from "./DianguanjiaSettingsPage";
import { SyncSettingsPage } from "../../features/sync";
import { useProjects } from "../../features/projects";
import { ProjectsSettingsPage } from "./ProjectsSettingsPage";
import { ExternalStorageSettingsGroup } from "../../features/external-storage";
import { BatterySettings } from "../../features/battery/BatterySettings";
import { isPluginSettingsFocus, SETTINGS_FOCUS_EVENT, SETTINGS_FOCUS_STORAGE_KEY, takeFocusRequest } from "./storage";
import { useSettingsPanelPreview } from "./useSettingsPanelPreview";
import { appearancePreviewMode, featurePreviewMode } from "./appearancePreview";
import type { RequestPanelPreview } from "./panelPreview";
import { TodosSettingsPage } from "./TodosSettingsPage";
import { TranslationSettingsPage } from "./TranslationSettingsPage";
import { AboutSettingsPage } from "./AboutSettingsPage";
import { DEFAULT_SETTINGS, withAppearanceFrom } from "../../features/appearance/settings";
import { ResetAppearanceButton } from "../../features/appearance/ResetAppearanceButton";
import { withColorBackup } from "../../features/appearance/storage";
import type { IslandSettings } from "../../features/appearance/types";
import type { BarPageState } from "../../features/appearance/barPages";
import type { QQNotificationsController } from "../../features/messages/qq-notifications/QQNotifications";
import type { WeChatRemindersController } from "../../features/messages/wechat/WeChatReminders";
import { useClipboardSettings } from "../../features/clipboard/useClipboardSettings";
import { getCaptureConfig, listenCaptureChanged } from "../../features/notification-capture/api";
import { useSaveDirectorySetting } from "../../features/todos/useSaveDirectorySetting";
import { useLocale, useTranslation } from "../../i18n";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { useCategoryTitle } from "./useCategoryTitle";
import { useSettingsSearch, type SettingsSearchTarget } from "./useSettingsSearch";
import { builtinToolAnchor, hookRepairTarget, pluginToolAnchor } from "./agentToolPlacement";

type PluginSettingsPageProps = {
  settings: IslandSettings;
  onSettingsChange: (settings: IslandSettings | ((current: IslandSettings) => IslandSettings)) => void;
  onPreview: RequestPanelPreview;
  liveBarState?: BarPageState;
};

/** Plugin pages with controls of their own; a packaged plugin's manifest settings follow below. */
const STANDALONE_SETTINGS_PAGES: Partial<Record<SettingsCategory, ComponentType<PluginSettingsPageProps>>> = {
  clockWeather: ClockWeatherSettingsPage,
  centeredClock: CenteredClockSettingsPage,
  screenshot: ScreenshotPluginSettings,
  "plugin:window-topmost": WindowTopmostSettingsPage,
  "plugin:offWorkCountdown": OffWorkCountdownSettingsPage,
  "plugin:bookkeeping": BookkeepingSettingsPage,
  "plugin:dianguanjia": DianguanjiaSettingsPage,
  "plugin:projects": ProjectsSettingsPage,
  "plugin:sync": SyncSettingsPage,
  "plugin:externalStorage": () => <ExternalStorageSettingsGroup />,
  devices: DeviceBatterySettings,
  battery: ({ settings, onSettingsChange, onPreview }) => <BatterySettings preferences={settings}
    onChange={(patch) => {
      onSettingsChange((current) => ({ ...current, ...patch }));
      onPreview(patch.batteryHideWhenFullInBar !== undefined ? "expanded" : patch.batteryHistoryEnabled === undefined ? "collapsed" : "batteryPanel");
    }} />,
};

/**
 * Every settings page with its sidebar. Shown as a page of the island or in the
 * standalone settings window; the host owns the settings and where they are saved.
 */
export function SettingsPanel({
  settings,
  onSettingsChange,
  qqNotifications,
  wechatReminders,
  detached,
  standalone = false,
  onDetachedChange,
  onContentHeight,
  liveBarState,
}: {
  settings: IslandSettings;
  onSettingsChange: (settings: IslandSettings | ((current: IslandSettings) => IslandSettings)) => void;
  qqNotifications: QQNotificationsController;
  wechatReminders: WeChatRemindersController;
  /** Whether settings open in their own window (General → Separate settings window). */
  detached: boolean;
  standalone?: boolean;
  onDetachedChange: (detached: boolean) => void;
  /** As a page of the island: told the height the open page needs, to size the island to it. */
  onContentHeight?: (height: number) => void;
  liveBarState?: BarPageState;
}) {
  const { locale, setLocale } = useLocale();
  const t = useTranslation();
  const classic = useLegacySettingsUi();
  const setSettings = onSettingsChange;
  const onPreview = useSettingsPanelPreview(standalone);
  const updateFeatureSettings: PluginSettingsPageProps["onSettingsChange"] = (next) => {
    setSettings(next);
    if (typeof next === "function") return;
    const preview = featurePreviewMode(settings, next);
    if (preview) onPreview(preview);
  };
  const saveDirectory = useSaveDirectorySetting();
  const [category, setCategory] = useState<SettingsCategory>(DEFAULT_SETTINGS_CATEGORY);
  const [searchTarget, setSearchTarget] = useState<SettingsSearchTarget | null>(null);
  const [pluginSearchQuery, setPluginSearchQuery] = useState("");
  const capabilities = usePlatformCapabilities();
  const placed = usePlacedPlugins();
  const [clipboardSettings] = useClipboardSettings();
  const [captureEnabled, setCaptureEnabled] = useState<boolean | null>(capabilities.notificationCapture ? null : false);
  useEffect(() => {
    if (!capabilities.notificationCapture) {
      setCaptureEnabled(false);
      return;
    }
    let active = true;
    const refresh = () => {
      void getCaptureConfig()
        .then((config) => { if (active) setCaptureEnabled(config.enabled); })
        .catch(() => { if (active) setCaptureEnabled(false); });
    };
    refresh();
    let unlisten: (() => void) | null = null;
    void listenCaptureChanged(refresh).then((stop) => {
      if (active) unlisten = stop;
      else stop();
    }).catch(() => {});
    return () => {
      active = false;
      unlisten?.();
    };
  }, [capabilities.notificationCapture]);
  const hasMessagePlugin = placed.some((plugin) => plugin.category === "messages");
  const hiddenCategories = useMemo<ReadonlySet<SettingsCategory>>(() => {
    const hidden = new Set<SettingsCategory>();
    if (!settings.todoEnabled) hidden.add("todos");
    if (!settings.musicEnabled) hidden.add("music");
    if (!settings.translationEnabled) hidden.add("translation");
    if (!clipboardSettings.enabled && !settings.shelfEnabled) hidden.add("clipboard");
    const messagesOn = (capabilities.qqNotifications && qqNotifications.snapshot.enabled)
      || (capabilities.wechatReminders && wechatReminders.snapshot.enabled)
      || settings.mailEnabled
      || (capabilities.notificationCapture && captureEnabled !== false)
      || hasMessagePlugin;
    if (!messagesOn) hidden.add("messages");
    if (!settings.agentStatusEnabled) hidden.add("agents");
    return hidden;
  }, [
    settings.todoEnabled, settings.musicEnabled, settings.translationEnabled, settings.shelfEnabled,
    settings.mailEnabled, settings.agentStatusEnabled, clipboardSettings.enabled,
    capabilities.qqNotifications, qqNotifications.snapshot.enabled,
    capabilities.wechatReminders, wechatReminders.snapshot.enabled,
    capabilities.notificationCapture, captureEnabled, hasMessagePlugin,
  ]);
  const categoryTitle = useCategoryTitle();
  const pluginPages = standalonePages(placed);
  const categoryList = useMemo(
    () => settingsGroups(pluginPages.map((plugin) => plugin.category as SettingsCategory), capabilities, hiddenCategories)
      .flatMap((group) => group.categories),
    [pluginPages, capabilities, hiddenCategories],
  );
  const revealSetting = useCallback((target: SettingsSearchTarget) => {
    const tool = classic && target.category === "agents" && /^(builtin|native|package):/.test(target.anchor ?? "");
    const page = tool ? "agentConnect" : target.category;
    if (page === "plugins" && target.anchor?.startsWith("plugin-card:")) setPluginSearchQuery("");
    setSearchTarget({ ...target, category: page });
    setCategory(page);
  }, [classic]);
  const openPluginSettings = useOpenPluginSettings(setCategory, revealSetting);

  const pageFor = (entry: SettingsCategory, indexing = false) => {
    const pluginPage = pluginPages.find((plugin) => plugin.category === entry);
    const CustomPage = STANDALONE_SETTINGS_PAGES[entry];
    return (
      <>
        {entry === "general" && (
          <GeneralSettingsPage
            locale={locale}
            settings={settings}
            detachedSettings={detached}
            onLocaleChange={setLocale}
            onSettingsChange={setSettings}
            onDetachedSettingsChange={onDetachedChange}
          />
        )}
        {entry === "appearance" && (
          <AppearanceSettingsPage settings={settings} onSettingsChange={setSettings} standalone={standalone} onPreview={onPreview} liveBarState={liveBarState}
            messagesOn={qqNotifications.snapshot.enabled || wechatReminders.snapshot.enabled} />
        )}
        {entry === "todos" && (
          <TodosSettingsPage
            settings={settings}
            saveDirectory={saveDirectory}
            onSettingsChange={updateFeatureSettings}
            onPreview={onPreview}
          />
        )}
        {entry === "messages" && (
          <MessagesSettingsPage settings={settings} qqNotifications={qqNotifications} wechatReminders={wechatReminders} onSettingsChange={updateFeatureSettings} />
        )}
        {entry === "translation" && <TranslationSettingsPage settings={settings} onSettingsChange={updateFeatureSettings} onPreview={onPreview} />}
        {entry === "clipboard" && <ClipboardSettingsPage settings={settings} onSettingsChange={updateFeatureSettings} />}
        {entry === "music" && <MusicSettingsPage settings={settings} onSettingsChange={updateFeatureSettings} standalone={standalone} />}
        {(entry === "agents" || entry === "agentConnect") && <AgentSettingsPage
          section={classic && !indexing ? (entry === "agents" ? "sessions" : "tools") : "all"} settings={settings} onSettingsChange={updateFeatureSettings}
          placed={placed} target={indexing ? null : searchTarget} indexing={indexing}
          onReveal={revealSetting} onOpenMarket={() => changeCategory("plugins")} />}
        {pluginPage && CustomPage && <CustomPage settings={settings} onSettingsChange={setSettings} onPreview={onPreview} liveBarState={liveBarState} />}
        {pluginPage && <PluginPageGroups page={pluginPage.category} />}
        {entry === "plugins" && <PluginsSettingsPage embedded={!standalone} settings={settings} onSettingsChange={setSettings} onOpenSettings={openPluginSettings}
          searchQuery={pluginSearchQuery} onSearchQueryChange={setPluginSearchQuery}
          leading={!indexing ? (query: string) => <BasicPluginCards group="basic" settings={settings} onSettingsChange={updateFeatureSettings}
            qq={qqNotifications} wechat={wechatReminders} onOpen={setCategory} searchQuery={query} /> : null}>
          {!indexing ? (query: string) => <BasicPluginCards group="agents" settings={settings} onSettingsChange={updateFeatureSettings}
            qq={qqNotifications} wechat={wechatReminders} onOpen={setCategory} searchQuery={query} /> : null}
        </PluginsSettingsPage>}
        {entry === "about" && <AboutSettingsPage />}
      </>
    );
  };

  // Live status changes do not invalidate the search index; installation and manifest changes do.
  const pluginRevision = JSON.stringify(placed.map((plugin) => [plugin.id, plugin.category, plugin.native,
    plugin.external?.manifest, plugin.external?.enabled]));
  // Project names, descriptions and status headings are part of the generated search index.
  const { state: projects } = useProjects();
  const searchRevision = useMemo(() => ({ settings, pluginRevision, projects }), [settings, pluginRevision, projects]);
  const search = useSettingsSearch({
    renderPage: pageFor,
    categories: categoryList,
    titleFor: categoryTitle,
    revision: searchRevision,
    pageKeywords: { agents: [t.settings.agent.tools.legacySessions, t.settings.agent.tools.legacyConnect] },
    onOpen: revealSetting,
  });
  const clearSearch = search.clear;

  const changeCategory = useCallback((next: SettingsCategory) => {
    setSearchTarget(null);
    clearSearch();
    setCategory(next);
  }, [clearSearch]);

  const activeCategory = useAvailableCategory(category, placed, changeCategory, hiddenCategories);
  const highlightSaveDirectory = saveDirectory.highlight;

  // The island asks for the save path when an export has nowhere to go; it lives on the todos page.
  const focusSavePath = useCallback(() => {
    changeCategory("todos");
    highlightSaveDirectory();
  }, [changeCategory, highlightSaveDirectory]);
  // A part of the island (or the translation window) asked for one of the pages.
  const focusRequestedSection = useCallback(() => {
    const section = takeFocusRequest();
    if (section === "savePath") focusSavePath();
    if (section === "translation") changeCategory("translation");
    if (section === "music") changeCategory("music");
    if (section === "devices") changeCategory("devices");
    if (section === "mail") changeCategory("messages");
    if (section === "updates") changeCategory("about");
    if (section === "plugins") changeCategory("plugins");
    if (section === "agents") changeCategory("agents");
    if (section === "agentConnect") {
      clearSearch();
      revealSetting({ category: "agents", kind: "row", title: t.settings.agent.tools.hooks,
        anchor: builtinToolAnchor(hookRepairTarget(settings)), rowAnchor: "hooks" });
    }
    if (section === "agentAlerts" || section === "sounds" || section === "agentApprovals") {
      clearSearch();
      revealSetting({ category: "agents", kind: "group", title: t.settings.agent.tools.alertsApproval, anchor: "ai:alerts" });
    }
    if (section === "shelf") {
      clearSearch();
      setSearchTarget({ category: "clipboard", kind: "group", title: t.settings.categories.shelf });
      setCategory("clipboard");
    }
    if (isPluginSettingsFocus(section)) {
      const id = section.slice("plugin:".length);
      const tool = placed.find((plugin) => plugin.category === "agents" && plugin.id === id);
      if (tool) {
        clearSearch();
        revealSetting({ category: "agents", kind: "group", title: tool.id, anchor: pluginToolAnchor(tool) });
      } else if (pluginPages.some((plugin) => plugin.category === section)) {
        changeCategory(section);
      } else {
        clearSearch();
        revealSetting({ category: "plugins", kind: "group", title: id, anchor: `plugin-card:${id}` });
      }
    }
  }, [changeCategory, clearSearch, focusSavePath, t.settings.categories.shelf, t.settings.agent.tools, revealSetting, placed, pluginPages, settings]);

  useEffect(() => {
    focusRequestedSection();
    const onRequest = (event: StorageEvent) => {
      if (event.key === SETTINGS_FOCUS_STORAGE_KEY && event.newValue !== null) focusRequestedSection();
    };
    window.addEventListener("storage", onRequest);
    window.addEventListener(SETTINGS_FOCUS_EVENT, focusRequestedSection);
    return () => {
      window.removeEventListener("storage", onRequest);
      window.removeEventListener(SETTINGS_FOCUS_EVENT, focusRequestedSection);
    };
  }, [focusRequestedSection]);

  const resetAppearance = useCallback(() => {
    const next = withColorBackup(settings, withAppearanceFrom(settings, DEFAULT_SETTINGS));
    setSettings(next);
    if (next !== settings) onPreview(appearancePreviewMode(settings, next) ?? "collapsed");
  }, [settings, setSettings, onPreview]);

  return (
    <LayoutEditor
      key={activeCategory}
      category={activeCategory}
      onCategoryChange={changeCategory}
      onContentHeight={onContentHeight}
      titleAction={activeCategory === "appearance" && <ResetAppearanceButton onReset={resetAppearance} />}
      search={search}
      target={searchTarget}
      hiddenCategories={hiddenCategories}
    >
      {pageFor(activeCategory)}
    </LayoutEditor>
  );
}
