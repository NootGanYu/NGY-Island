import {
  MANUAL_QUOTA_SOURCES, MAX_MANUAL_RESETS, isAntigravityAccount, normalizeManualResets,
  type ManualQuotaSource, type ManualReset, type ManualResets,
} from "../../agent-status/index.ts";
import { normalizeProjectsState, type Project, type ProjectItem } from "../../projects/data/index.ts";
import {
  createDefaultBookkeepingState,
  normalizeBookkeepingState,
  type BookkeepingState,
} from "../../bookkeeping/data/index.ts";
type BookkeepingRecord = BookkeepingState["records"][number];
import {
  makeConflictId,
  type SyncConflictEntity,
  type SyncFieldConflict,
} from "../../todo-sync/conflicts.ts";

export type PluginSwitch = "on" | "off" | "absent";
// Earlier v2 clients preserve unknown preferences, but drop unknown top-level plugin fields.
type ManualQuotaSnapshot = {
  records: ManualResets;
  removed: Partial<Record<ManualQuotaSource, string[]>>;
};

export type PluginSnapshot = {
  switches: Record<string, PluginSwitch>;
  preferences: Record<string, unknown> & { manualQuotaResets?: ManualQuotaSnapshot };
  projects: Project[];
  items: ProjectItem[];
  bookkeeping: BookkeepingState;
  removed: { projects: string[]; items: string[]; records: string[] };
};

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// serde_json may reorder object keys in transit. Array order remains significant.
export function stable(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) => isObject(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
    : item);
}

function invalid(): never {
  throw new Error("todo-sync:response");
}

function ids(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((id) => typeof id === "string" && id)) invalid();
  return [...new Set<string>(value)].sort();
}

function validateManualQuota(value: unknown) {
  if (!isObject(value) || !isObject(value.removed)) invalid();
  const records = normalizeManualResets(value.records);
  const removed: ManualQuotaSnapshot["removed"] = {};
  for (const source of MANUAL_QUOTA_SOURCES) {
    if (value.removed[source] !== undefined) removed[source] = ids(value.removed[source]);
  }
  if (stable({ records, removed }) !== stable(value)) invalid();
}

export function parsePluginSnapshot(raw: unknown): PluginSnapshot {
  if (!isObject(raw) || !isObject(raw.switches) || !isObject(raw.preferences)
    || !isObject(raw.removed) || !Array.isArray(raw.projects) || !Array.isArray(raw.items)) invalid();
  const switches: Record<string, PluginSwitch> = {};
  for (const [id, value] of Object.entries(raw.switches).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id) || id === "sync" || id in Object.prototype
      || (value !== "on" && value !== "off" && value !== "absent")) invalid();
    switches[id] = value;
  }
  const { projects, items } = normalizeProjectsState(raw);
  const bookkeeping = normalizeBookkeepingState(raw.bookkeeping);
  // Never turn a truncated or invalid dataset into a deletion.
  if (raw.preferences.manualQuotaResets !== undefined) validateManualQuota(raw.preferences.manualQuotaResets);
  if (stable(projects) !== stable(raw.projects) || stable(items) !== stable(raw.items)
    || stable(bookkeeping) !== stable(raw.bookkeeping)) invalid();
  const removed = { projects: ids(raw.removed.projects), items: ids(raw.removed.items), records: ids(raw.removed.records) };
  return { switches, preferences: JSON.parse(stable(raw.preferences)), projects, items, bookkeeping, removed };
}

type Row = { id: string; updatedAt?: number };

export type MergePluginOptions = {
  preferRemoteOnFieldConflict?: boolean;
};

export function mergePluginSnapshots(
  base: PluginSnapshot | undefined,
  local: PluginSnapshot,
  remote?: PluginSnapshot,
  options?: MergePluginOptions,
): { data: PluginSnapshot; conflicted: boolean; conflicts: SyncFieldConflict[] } {
  const conflicts: SyncFieldConflict[] = [];
  if (!remote) {
    if (base) throw new Error("todo-sync:version");
    return { data: local, conflicted: false, conflicts };
  }
  const preferRemote = Boolean(options?.preferRemoteOnFieldConflict);
  const detectedAt = Date.now();
  let conflicted = false;

  function pick<T>(before: T | undefined, here: T, there: T): T {
    if (there === undefined || stable(there) === stable(here)) return here;
    if (here === undefined || before === undefined || stable(here) === stable(before)) return there;
    if (stable(there) !== stable(before)) conflicted = true;
    return here;
  }

  function mergeRecordFields<T extends Record<string, unknown>>(
    entity: SyncConflictEntity,
    recordId: string,
    label: string,
    fieldNames: readonly string[],
    previous: T | undefined,
    here: T,
    there: T,
    source?: ManualQuotaSource,
  ): T {
    const merged: Record<string, unknown> = { ...there };
    let rowConflicted = false;
    for (const field of fieldNames) {
      const bVal = previous?.[field];
      const lVal = here[field];
      const rVal = there[field];
      if (stable(lVal) === stable(rVal)) {
        if (lVal === undefined) delete merged[field];
        else merged[field] = lVal;
        continue;
      }
      const localChanged = previous === undefined || stable(lVal) !== stable(bVal);
      const remoteChanged = previous === undefined || stable(rVal) !== stable(bVal);
      if (localChanged && remoteChanged) {
        if (source === "antigravity" && isAntigravityAccount(recordId)) {
          // Both devices can discover the same login on opposite sides of a weekly reset.
          if (field === "resetsAt" && typeof lVal === "number" && typeof rVal === "number") {
            merged[field] = Math.max(lVal, rVal);
            continue;
          }
          if (field === "note" && !previous && (lVal === undefined || rVal === undefined)) {
            merged[field] = lVal ?? rVal;
            continue;
          }
        }
        conflicted = true;
        rowConflicted = true;
        conflicts.push({
          id: makeConflictId(entity, recordId, field, source),
          entity,
          recordId,
          ...(source ? { source } : {}),
          label,
          field,
          baseValue: bVal,
          localValue: lVal,
          remoteValue: rVal,
          detectedAt,
        });
        const chosen = preferRemote ? rVal : lVal;
        if (chosen === undefined) delete merged[field];
        else merged[field] = chosen;
      } else if (localChanged) {
        if (lVal === undefined) delete merged[field];
        else merged[field] = lVal;
      } else {
        if (rVal === undefined) delete merged[field];
        else merged[field] = rVal;
      }
    }
    if ("updatedAt" in here && "updatedAt" in there) {
      const lUpd = typeof here.updatedAt === "number" ? here.updatedAt : 0;
      const rUpd = typeof there.updatedAt === "number" ? there.updatedAt : 0;
      merged.updatedAt = rowConflicted && preferRemote ? rUpd : Math.max(lUpd, rUpd);
    }
    return merged as T;
  }

  function fields<T>(before: Record<string, T> | undefined, here: Record<string, T>, there: Record<string, T>) {
    const keys = [...new Set([...Object.keys(here), ...Object.keys(there)])].sort();
    return Object.fromEntries(keys.map((key) => [key, pick(before?.[key], here[key], there[key])])) as Record<string, T>;
  }

  function mergePreferences(there: PluginSnapshot["preferences"]) {
    const result: PluginSnapshot["preferences"] = {};
    const here = local.preferences;
    for (const key of [...new Set([...Object.keys(here), ...Object.keys(there)])].sort()) {
      if (key === "manualQuotaResets") continue;
      const previous = base?.preferences[key];
      const a = here[key];
      const b = there[key];
      // Merge independent settings, but keep composite values such as a city and its coordinates together.
      result[key] = isObject(previous) && isObject(a) && isObject(b)
        ? fields(previous, a, b) : pick(previous, a, b);
    }
    const old = base?.preferences.manualQuotaResets;
    const left = here.manualQuotaResets ?? old;
    const right = there.manualQuotaResets ?? old;
    if (left || right) {
      const quota: ManualQuotaSnapshot = { records: {}, removed: {} };
      for (const source of MANUAL_QUOTA_SOURCES) {
        const dead = new Set([...(old?.removed[source] ?? []), ...(left?.removed[source] ?? []), ...(right?.removed[source] ?? [])]);
        const records = rows<ManualReset>(
          dead, "manualReset", ["alias", "resetsAt", "note"], (record) => record.alias,
          old?.records[source] ?? [], left?.records[source] ?? [], right?.records[source] ?? [], source,
        );
        if (records.length > MAX_MANUAL_RESETS) throw new Error("todo-sync:manual_quota_limit");
        if (records.length) quota.records[source] = records;
        if (dead.size) quota.removed[source] = [...dead].sort();
      }
      result.manualQuotaResets = quota;
    }
    return result;
  }

  const tombstones = (key: keyof PluginSnapshot["removed"]) =>
    new Set([...(base?.removed[key] ?? []), ...local.removed[key], ...remote.removed[key]]);
  const removed = { projects: tombstones("projects"), items: tombstones("items"), records: tombstones("records") };

  function rows<T extends Row>(
    dead: Set<string>,
    entity: SyncConflictEntity,
    fieldNames: readonly string[],
    labelOf: (item: T) => string,
    old: T[],
    here: T[],
    there: T[],
    source?: ManualQuotaSource,
  ): T[] {
    const before = new Map(old.map((item) => [item.id, item]));
    const left = new Map(here.map((item) => [item.id, item]));
    const right = new Map(there.map((item) => [item.id, item]));
    const result: T[] = [];
    for (const id of new Set([...right.keys(), ...left.keys(), ...before.keys()])) {
      const a = left.get(id);
      const b = right.get(id);
      const previous = before.get(id);
      if (dead.has(id) || (previous && (!a || !b))) {
        dead.add(id);
        if (previous && (a || b) && stable(a ?? b) !== stable(previous)) conflicted = true;
      } else if (a && b) {
        if (stable(a) === stable(b)) {
          result.push(a);
        } else {
          result.push(
            mergeRecordFields(
              entity,
              id,
              labelOf(b) || labelOf(a),
              fieldNames,
              previous as Record<string, unknown> | undefined,
              a as unknown as Record<string, unknown>,
              b as unknown as Record<string, unknown>,
              source,
            ) as unknown as T,
          );
        }
      } else if (a) {
        result.push(a);
      } else if (b) {
        result.push(b);
      }
    }
    return result;
  }

  const projects = rows<Project>(
    removed.projects,
    "project",
    ["name", "description"],
    (p) => p.name,
    base?.projects ?? [],
    local.projects,
    remote.projects,
  );
  const parents = new Set(projects.map((row) => row.id));
  const items = rows<ProjectItem>(
    removed.items,
    "projectItem",
    ["projectId", "title", "note", "status", "previousStatus", "completedAt"],
    (it) => it.title,
    base?.items ?? [],
    local.items,
    remote.items,
  ).filter((row) => {
    if (parents.has(row.projectId)) return true;
    removed.items.add(row.id);
    conflicted = true;
    return false;
  });

  const ledger = local.bookkeeping;
  const cloud = remote.bookkeeping;
  const old = base?.bookkeeping;
  function categories(kind: "expense" | "income") {
    const a = ledger.categories[kind];
    const b = cloud.categories[kind];
    const previous = (old ?? createDefaultBookkeepingState()).categories[kind];
    return [...new Set([...b, ...a])].filter((name) => !previous.includes(name) || (a.includes(name) && b.includes(name)));
  }

  const records = rows<BookkeepingRecord>(
    removed.records,
    "ledgerRecord",
    ["kind", "amountCents", "category", "note", "occurredAt"],
    (r) => r.note || r.category,
    old?.records ?? [],
    ledger.records,
    cloud.records,
  );

  const data: PluginSnapshot = {
    switches: fields(base?.switches, local.switches, remote.switches),
    preferences: mergePreferences(remote.preferences),
    projects,
    items,
    bookkeeping: {
      records,
      categories: { expense: categories("expense"), income: categories("income") },
      showInCollapsed: pick(old?.showInCollapsed, ledger.showInCollapsed, cloud.showInCollapsed),
    },
    removed: {
      projects: [...removed.projects].sort(), items: [...removed.items].sort(), records: [...removed.records].sort(),
    },
  };
  return { data: parsePluginSnapshot(data), conflicted, conflicts };
}
