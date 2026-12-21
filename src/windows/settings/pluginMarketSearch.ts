import { matchSettingsQuery, normalizeSearchText } from "./settingsSearch.ts";

/** Searchable metadata for one plugin market card. */
export type PluginSearchable = {
  name: string;
  description: string;
  zhName?: string;
  enName?: string;
  authors: readonly { name: string }[];
};

/** Aliases and descriptive terms shared by the market filter and global settings search. */
export function pluginSearchKeywords(item: PluginSearchable): string[] {
  const seen = new Set<string>();
  const add = (value: string | undefined) => {
    const trimmed = value?.trim();
    if (trimmed) seen.add(trimmed);
  };
  add(item.zhName);
  add(item.enName);
  for (const author of item.authors) {
    const handle = author.name.trim();
    if (!handle) continue;
    add(handle);
    add(handle.startsWith("@") ? handle : `@${handle}`);
  }
  add(item.description);
  return [...seen];
}

/** Whether a plugin card answers the query across name (current, zh-CN, en), authors and description. */
export function matchesPluginCardQuery(item: PluginSearchable, query: string): boolean {
  if (!normalizeSearchText(query)) return true;
  const haystack = [item.name, ...pluginSearchKeywords(item)].join(" ");
  return matchSettingsQuery(haystack, query) > 0;
}

/** Filters plugin cards while preserving their current display order. */
export function filterPluginCards<T>(
  items: readonly T[],
  toSearchable: (item: T) => PluginSearchable,
  query: string,
): T[] {
  if (!normalizeSearchText(query)) return [...items];
  return items.filter((item) => matchesPluginCardQuery(toSearchable(item), query));
}
