import { useEffect, useRef, type ReactNode } from "react";
import { standalonePages } from "../../features/plugins/placement.ts";
import { pluginLineIcon } from "../../features/plugins/pluginLineIcons";
import { usePlacedPlugins } from "../../features/plugins/usePlacedPlugins";
import { useTranslation } from "../../i18n";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { settingsGroups, type SettingsCategory } from "./categories";
import { hasSettingsIcon, SettingsCategoryIcon } from "./SettingsCategoryIcon";
import { legacySidebarIcon } from "./legacySidebarIcons";
import { useLegacySettingsUi } from "./legacyUi";
import { useCategoryTitle } from "./useCategoryTitle";
import "./SettingsSidebar.css";

/**
 * The settings page list: icon and name per page, the groups set apart by a gap rather than
 * headings. Plugins and About follow the AI Agent pages.
 */
export function SettingsSidebar({
  category,
  onCategoryChange,
  searchField,
  hiddenCategories,
}: {
  category: SettingsCategory;
  onCategoryChange: (category: SettingsCategory) => void;
  /** The search field above the page list, when the host offers settings search. */
  searchField?: ReactNode;
  /** Categories bound to disabled built-in plugins/features, hidden until re-enabled in Plugins. */
  hiddenCategories?: ReadonlySet<SettingsCategory>;
}) {
  const t = useTranslation();
  const text = t.settings.categories;
  const categoryTitle = useCategoryTitle();
  const legacy = useLegacySettingsUi();
  const capabilities = usePlatformCapabilities();
  // Plugins with a page of their own follow at the end of Features, as their catalog entry declares.
  const pluginPages = standalonePages(usePlacedPlugins());
  const groups = settingsGroups(
    pluginPages.map((plugin) => plugin.category as SettingsCategory),
    capabilities,
    hiddenCategories,
  );
  const listRef = useRef<HTMLDivElement>(null);
  // The list can outgrow a short window or the island; keep the open page in sight.
  useEffect(() => {
    listRef.current?.querySelector(".settings-sidebar__item--active")?.scrollIntoView({ block: "nearest" });
  }, [category]);

  const item = (entry: SettingsCategory) => {
    const plugin = pluginPages.find((item) => item.category === entry);
    const LegacyIcon = plugin ? pluginLineIcon(plugin.id, plugin.external?.manifest.panel?.icon) : legacySidebarIcon(entry);
    const label = categoryTitle(entry);
    const isActive = entry === category;
    return (
      <li key={entry}>
        <button
          className={`settings-sidebar__item${isActive ? " settings-sidebar__item--active" : ""}`}
          type="button"
          aria-current={isActive ? "page" : undefined}
          data-category={entry}
          onClick={() => onCategoryChange(entry)}
        >
          {legacy ? <LegacyIcon size={16} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
            : (plugin || !hasSettingsIcon(entry)
            ? <SettingsCategoryIcon plugin={{ id: plugin?.id ?? entry, panelIcon: plugin?.external?.manifest.panel?.icon }} />
            : <SettingsCategoryIcon name={entry} />)}
          <span>{label}</span>
        </button>
      </li>
    );
  };

  return (
    <nav className={`settings-sidebar${legacy ? " settings-sidebar--legacy" : ""}`} aria-label={text.label}>
      {!legacy && searchField}
      <div className="settings-sidebar__list" ref={listRef}>
        {groups.map((group) => (
          <section
            className="settings-sidebar__group"
            key={group.label ?? group.categories.join()}
            aria-label={group.label ? text.groups[group.label] : undefined}
          >
            <ul>
              {group.categories.map(item)}
              {legacy && group.label === "agents" && !hiddenCategories?.has("agents") && item("agentConnect")}
            </ul>
          </section>
        ))}
      </div>
    </nav>
  );
}
