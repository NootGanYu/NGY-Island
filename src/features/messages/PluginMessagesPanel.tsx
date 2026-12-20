import { useEffect, useState, type ReactNode } from "react";
import { runPluginAction, usePlugins } from "../plugins";
import { useLocale, useTranslation } from "../../i18n";
import { usePluginNotifications } from "./pluginNotifications";
import { PluginNotificationCard } from "./PluginNotificationCard";

export function PluginMessagesPanel({ navigation, isOpen = true }: { navigation: ReactNode; isOpen?: boolean }) {
  const t = useTranslation();
  const items = usePluginNotifications();
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const { live, registry } = usePlugins();
  const text = t.settings.plugins;
  const lang = useLocale().locale === "zh-CN" ? "zh-CN" : "en";
  const groups = Object.keys(live).filter(id => live[id].inbox && registry.installed[id]?.enabled)
    .sort((a, b) => (live[b].inbox?.alertAt ?? 0) - (live[a].inbox?.alertAt ?? 0));
  if (items.some(item => !item.inbox)) groups.push("");
  const group = selected !== null && groups.includes(selected) ? selected : groups[0] ?? "";
  const active = live[group]?.inbox;
  const visible = items.filter(item => group ? item.pluginId === group : !item.inbox);
  const provider = registry.installed[group]?.manifest;
  const activity = active?.signedIn && provider?.actions.some(a => a.id === "activity");
  useEffect(() => {
    if (isOpen && activity) void runPluginAction(group, "activity").catch(() => {});
  }, [activity, group, isOpen]);
  const turn = (action: string) => { void runPluginAction(group, action).catch(e => setError(String(e))); };
  return <section className="qq-panel">
    <header className="qq-panel__header">{navigation}</header>
    {groups.length > 1 && <div className="message-sources">
      {groups.map(id => <button key={id} aria-pressed={group === id} onClick={() => setSelected(id)}>
        {id ? registry.installed[id].manifest.name[lang] : text.more}
      </button>)}
    </div>}
    {active && active.pages > 1 && <div className="message-sources">
      <button disabled={active.page === 1} onClick={() => turn("previous")}>{text.previous}</button>
      <span>{active.page} / {active.pages}</span>
      <button disabled={active.page === active.pages} onClick={() => turn("next")}>{text.next}</button>
    </div>}
    {error && <p className="qq-panel__error" role="alert">{error}</p>}
    <div className="qq-panel__list message-card-list" role="list">
      {visible.map((n) => <PluginNotificationCard key={`${n.pluginId}/${n.id}`} notice={n} onError={setError} active={isOpen} />)}
      {visible.length === 0 && <div className="qq-panel__empty" role="status">{active?.status || t.common.noMessages}
        {!!active?.lastSync && <div>{text.sync} · {new Date(active.lastSync).toLocaleTimeString()}</div>}</div>}
    </div>
  </section>;
}
