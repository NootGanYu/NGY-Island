import { useEffect, useState } from "react";
import { Bell, FolderOpen, Mail, MessagesSquare, type LucideIcon } from "lucide-react";
import type { IslandSettings } from "../../features/appearance/types";
import { useClipboardSettings } from "../../features/clipboard/useClipboardSettings";
import type { QQNotificationsController } from "../../features/messages/qq-notifications/QQNotifications";
import type { WeChatRemindersController } from "../../features/messages/wechat/WeChatReminders";
import { getCaptureConfig, setCaptureConfig } from "../../features/notification-capture/api";
import { setNativePluginInstalled, useNativePluginStates } from "../../features/plugins/native";
import { OWN } from "../../features/plugins/native/catalog";
import { BASIC_PLUGIN_IDS, type BasicPluginId } from "../../features/plugins/native/storage";
import { TRANSLATIONS, useTranslation, type Translations } from "../../i18n";
import { isBasicPluginSupported } from "../../lib/platformCapabilities";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import type { StaticSettingsCategory } from "./categories";
import { useLegacySettingsUi } from "./legacyUi";
import { legacySidebarIcon } from "./legacySidebarIcons";
import { PluginMarketCard } from "./PluginMarketCard";
import { matchesPluginCardQuery } from "./pluginMarketSearch.ts";

type Binding = {
  name: string;
  description: string;
  page: StaticSettingsCategory;
  icon?: LucideIcon;
  enabled: boolean;
  change: (enabled: boolean) => void;
  busy?: boolean;
  error?: string | null;
};

type ModuleKey = "todoEnabled" | "musicEnabled" | "translationEnabled" | "shelfEnabled" | "mailEnabled" | "agentStatusEnabled";

function basicCardLabels(id: BasicPluginId, t: Translations): { name: string; description: string } {
  const { categories, modules, messageSources: messages } = t.settings;
  switch (id) {
    case "base-todo": return { name: categories.todos, description: modules.todo };
    case "base-music": return { name: categories.music, description: modules.music };
    case "base-translation": return { name: categories.translation, description: modules.translation };
    case "base-clipboard": return { name: t.island.pageNames.clipboard, description: modules.clipboard };
    case "base-shelf": return { name: categories.shelf, description: modules.shelf };
    case "base-qq": return { name: messages.qqTitle, description: t.qq.receive };
    case "base-wechat": return { name: messages.wechatTitle, description: t.wechat.receive };
    case "base-mail": return { name: categories.mail, description: modules.mail };
    case "base-capture": return { name: messages.captureTitle, description: messages.captureLocalHint };
    case "base-agents": return { name: categories.agents, description: modules.agents };
  }
}

/** Use each module's real controller. A second enable flag would drift from the original settings pages. */
export function BasicPluginCards({ settings, onSettingsChange, qq, wechat, onOpen, searchQuery = "", group = "all" }: {
  settings: IslandSettings;
  onSettingsChange: (next: IslandSettings) => void;
  qq: QQNotificationsController;
  wechat: WeChatRemindersController;
  onOpen: (page: StaticSettingsCategory) => void;
  searchQuery?: string;
  /** Splits non-agent base modules to the front and AI Tools to the agent tier at the end. */
  group?: "all" | "basic" | "agents";
}) {
  const t = useTranslation();
  const capabilities = usePlatformCapabilities();
  const classic = useLegacySettingsUi();
  const { basics } = useNativePluginStates();
  const [clipboard, setClipboard] = useClipboardSettings();
  const capture = useCaptureSwitch(capabilities.notificationCapture);
  const bind = (key: ModuleKey) => ({
    enabled: settings[key],
    change: (enabled: boolean) => onSettingsChange({ ...settings, [key]: enabled }),
  });
  const cards: Record<BasicPluginId, Binding> = {
    "base-todo": { ...basicCardLabels("base-todo", t), page: "todos", ...bind("todoEnabled") },
    "base-music": { ...basicCardLabels("base-music", t), page: "music", ...bind("musicEnabled") },
    "base-translation": { ...basicCardLabels("base-translation", t), page: "translation", ...bind("translationEnabled") },
    "base-clipboard": { ...basicCardLabels("base-clipboard", t), page: "clipboard",
      enabled: clipboard.enabled, change: (enabled) => void setClipboard({ ...clipboard, enabled }) },
    "base-shelf": { ...basicCardLabels("base-shelf", t), page: "clipboard", icon: FolderOpen, ...bind("shelfEnabled") },
    "base-qq": { ...basicCardLabels("base-qq", t), page: "messages",
      enabled: qq.snapshot.enabled, change: qq.setEnabled, busy: qq.busy, error: qq.actionError },
    "base-wechat": { ...basicCardLabels("base-wechat", t), page: "messages", icon: MessagesSquare,
      enabled: wechat.snapshot.enabled, change: wechat.setEnabled, busy: wechat.busy, error: wechat.actionError },
    "base-mail": { ...basicCardLabels("base-mail", t), page: "messages", icon: Mail, ...bind("mailEnabled") },
    "base-capture": { ...basicCardLabels("base-capture", t), page: "messages", icon: Bell, ...capture },
    "base-agents": { ...basicCardLabels("base-agents", t), page: "agents", ...bind("agentStatusEnabled") },
  };

  const groupIds = group === "basic"
    ? BASIC_PLUGIN_IDS.filter((id) => id !== "base-agents")
    : group === "agents"
      ? BASIC_PLUGIN_IDS.filter((id) => id === "base-agents")
      : BASIC_PLUGIN_IDS;

  return groupIds.filter((id) => isBasicPluginSupported(id, capabilities) && matchesPluginCardQuery({
    name: cards[id].name,
    description: cards[id].description,
    zhName: basicCardLabels(id, TRANSLATIONS["zh-CN"]).name,
    enName: basicCardLabels(id, TRANSLATIONS.en).name,
    authors: OWN,
  }, searchQuery)).map((id) => {
    const card = cards[id];
    const Icon = card.icon ?? legacySidebarIcon(card.page);
    const installed = card.enabled || basics.has(id);
    const update = (keep: boolean, enabled: boolean) => {
      setNativePluginInstalled(id, keep);
      if (enabled !== card.enabled) card.change(enabled);
    };
    return <PluginMarketCard classic={classic} key={id} name={card.name} description={card.description} authors={OWN} accent="#63b9df"
      icon={<span className="native-plugin-icon native-plugin-icon--weather plugin-card__tile" aria-hidden="true"><Icon size={22} strokeWidth={1.5} /></span>}
      installed={installed} enabled={card.enabled} switching={card.busy ?? false} reason={card.error || null}
      inDevelopment={false} comingSoon={false} onOpenSettings={card.enabled ? () => onOpen(card.page) : undefined}
      onToggle={(enabled) => update(true, enabled)} onChangeInstallation={() => update(!installed, !installed)} />;
  });
}

// Keep the user's application list, sound and filters even when the feature is removed.
function useCaptureSwitch(supported: boolean) {
  const [enabled, setEnabled] = useState<boolean | null>(supported ? null : false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!supported) return;
    let active = true;
    void getCaptureConfig().then((config) => { if (active) setEnabled(config.enabled); })
      .catch((reason: unknown) => { if (active) setError(String(reason)); });
    return () => { active = false; };
  }, [supported]);
  const change = async (next: boolean) => {
    setBusy(true);
    setError("");
    try {
      await setCaptureConfig({ ...await getCaptureConfig(), enabled: next });
      setEnabled(next);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };
  return { enabled: enabled === true, busy: busy || enabled === null, change, error };
}
