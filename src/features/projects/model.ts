import type {
  OpenProjectItemStatus,
  Project,
  ProjectDraft,
  ProjectItem,
  ProjectItemDraft,
  ProjectItemStatus,
  ProjectProgress,
  ProjectsMutationResult,
  ProjectsState,
} from "./types.ts";

export const ITEM_STATUSES: readonly ProjectItemStatus[] = ["todo", "inProgress", "verify", "done"];
export const ITEM_FILTERS = ["all", ...ITEM_STATUSES] as const;
export const OPEN_ITEM_STATUSES: readonly OpenProjectItemStatus[] = ["todo", "inProgress", "verify"];

const STATUS_ORDER: Readonly<Record<ProjectItemStatus, number>> = {
  inProgress: 0,
  verify: 1,
  todo: 2,
  done: 3,
};

export const GROUPED_ITEM_STATUSES: readonly ProjectItemStatus[] = ["inProgress", "verify", "todo", "done"];

export function isValidTimestamp(value: unknown): value is number {
  return typeof value === "number"
    && Number.isSafeInteger(value)
    && value >= 0
    && Number.isFinite(new Date(value).getTime());
}

export function isItemStatus(value: unknown): value is ProjectItemStatus {
  return typeof value === "string" && (ITEM_STATUSES as readonly string[]).includes(value);
}

export function isOpenItemStatus(value: unknown): value is OpenProjectItemStatus {
  return typeof value === "string" && (OPEN_ITEM_STATUSES as readonly string[]).includes(value);
}

export function compareProjects(left: Project, right: Project): number {
  if (left.createdAt !== right.createdAt) return left.createdAt - right.createdAt;
  return left.id.localeCompare(right.id);
}

export function compareItemsNewestFirst(left: ProjectItem, right: ProjectItem): number {
  if (left.createdAt !== right.createdAt) return right.createdAt - left.createdAt;
  return right.id.localeCompare(left.id);
}

export function compareItems(left: ProjectItem, right: ProjectItem): number {
  const statusDelta = STATUS_ORDER[left.status] - STATUS_ORDER[right.status];
  if (statusDelta !== 0) return statusDelta;
  return compareItemsNewestFirst(left, right);
}

export function sortProjects(projects: readonly Project[]): Project[] {
  return [...projects].sort(compareProjects);
}

export function sortItems(items: readonly ProjectItem[]): ProjectItem[] {
  return [...items].sort(compareItems);
}

export function itemsOfProject(state: ProjectsState, projectId: string): ProjectItem[] {
  return sortItems(state.items.filter((item) => item.projectId === projectId));
}

/** One pass for every project's badges and lists. Only the displayed groups need sorting. */
export function indexProjectItems(items: readonly ProjectItem[]) {
  const groups = new Map<string, { items: ProjectItem[]; remaining: number }>();
  for (const item of items) {
    const { projectId } = item;
    let group = groups.get(projectId);
    if (!group) {
      group = { items: [], remaining: 0 };
      groups.set(projectId, group);
    }
    group.items.push(item);
    if (item.status !== "done") group.remaining++;
  }
  return groups;
}

/** Keep newest items first and preserve row order when a row changes status on the island. */
export function itemsByFilter(items: readonly ProjectItem[]) {
  const all = [...items].sort(compareItemsNewestFirst);
  const byStatus: Record<ProjectItemStatus, ProjectItem[]> = { todo: [], inProgress: [], verify: [], done: [] };
  for (const item of all) byStatus[item.status].push(item);
  return { all, ...byStatus };
}

export type ProjectItemGroup = {
  status: ProjectItemStatus;
  items: ProjectItem[];
};

export function groupItemsByStatus(items: readonly ProjectItem[]): ProjectItemGroup[] {
  const sorted = sortItems(items);
  return GROUPED_ITEM_STATUSES.flatMap((status) => {
    const group = sorted.filter((item) => item.status === status);
    return group.length > 0 ? [{ status, items: group }] : [];
  });
}

export function sortStateItems(items: readonly ProjectItem[]): ProjectItem[] {
  return sortItems(items);
}

export function summarizeItems(items: readonly ProjectItem[]): ProjectProgress {
  let completed = 0;
  for (const item of items) {
    if (item.status === "done") completed += 1;
  }
  return { total: items.length, completed, remaining: items.length - completed };
}

export function projectProgress(state: ProjectsState, projectId: string): ProjectProgress {
  return summarizeItems(itemsOfProject(state, projectId));
}

export function unfinishedCount(state: ProjectsState, projectId: string): number {
  return projectProgress(state, projectId).remaining;
}

export function resolveSelectedProjectId(state: ProjectsState): string | null {
  if (state.selectedProjectId && state.projects.some((project) => project.id === state.selectedProjectId)) {
    return state.selectedProjectId;
  }
  return sortProjects(state.projects)[0]?.id ?? null;
}

export function resolveSelectedProject(state: ProjectsState): Project | null {
  const id = resolveSelectedProjectId(state);
  if (!id) return null;
  return state.projects.find((project) => project.id === id) ?? null;
}

function createId(prefix: string, takenIds: Iterable<string>, now: number): string {
  const taken = new Set(takenIds);
  const randomUuid = typeof globalThis.crypto?.randomUUID === "function"
    ? () => {
        try {
          return globalThis.crypto.randomUUID();
        } catch {
          return null;
        }
      }
    : () => null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = `${prefix}_${randomUuid() ?? `${now}_${Math.random().toString(36).slice(2, 10)}`}`;
    if (!taken.has(candidate)) return candidate;
  }
  let suffix = taken.size + 1;
  while (taken.has(`${prefix}_${now}_${suffix}`)) suffix += 1;
  return `${prefix}_${now}_${suffix}`;
}

export function addProject(
  state: ProjectsState,
  draft: ProjectDraft,
  now = Date.now(),
): ProjectsMutationResult<Project> {
  const name = draft.name.trim();
  if (!name) return { ok: false, error: "projectNameEmpty" };
  if (!isValidTimestamp(now)) return { ok: false, error: "saveFailed" };
  const project: Project = {
    id: createId("prj", state.projects.map((item) => item.id), now),
    name,
    description: (draft.description ?? "").trim(),
    createdAt: now,
    updatedAt: now,
  };
  const projects = [...state.projects, project];
  return {
    ok: true,
    value: project,
    state: {
      ...state,
      projects,
      selectedProjectId: project.id,
    },
  };
}

export function updateProject(
  state: ProjectsState,
  id: string,
  draft: ProjectDraft,
  now = Date.now(),
): ProjectsMutationResult<Project> {
  const index = state.projects.findIndex((item) => item.id === id);
  if (index < 0) return { ok: false, error: "projectNotFound" };
  const name = draft.name.trim();
  if (!name) return { ok: false, error: "projectNameEmpty" };
  if (!isValidTimestamp(now)) return { ok: false, error: "saveFailed" };
  const updated: Project = {
    ...state.projects[index],
    name,
    description: (draft.description ?? "").trim(),
    updatedAt: Math.max(state.projects[index].updatedAt, now),
  };
  const projects = state.projects.slice();
  projects[index] = updated;
  return { ok: true, value: updated, state: { ...state, projects } };
}

export function selectProject(state: ProjectsState, projectId: string): ProjectsMutationResult {
  if (!state.projects.some((project) => project.id === projectId)) {
    return { ok: false, error: "projectNotFound" };
  }
  if (state.selectedProjectId === projectId) return { ok: true, state };
  return { ok: true, state: { ...state, selectedProjectId: projectId } };
}

export function deleteProject(state: ProjectsState, id: string): ProjectsMutationResult {
  if (!state.projects.some((project) => project.id === id)) {
    return { ok: false, error: "projectNotFound" };
  }
  const projects = state.projects.filter((project) => project.id !== id);
  const items = state.items.filter((item) => item.projectId !== id);
  const selectedProjectId = state.selectedProjectId === id || state.selectedProjectId === null
    ? sortProjects(projects)[0]?.id ?? null
    : state.selectedProjectId;
  return { ok: true, state: { ...state, projects, items, selectedProjectId } };
}

export function addItem(
  state: ProjectsState,
  projectId: string,
  draft: ProjectItemDraft,
  now = Date.now(),
): ProjectsMutationResult<ProjectItem> {
  if (!state.projects.some((project) => project.id === projectId)) {
    return { ok: false, error: "projectNotFound" };
  }
  const title = draft.title.trim();
  if (!title) return { ok: false, error: "itemTitleEmpty" };
  if (!isValidTimestamp(now)) return { ok: false, error: "saveFailed" };
  const item: ProjectItem = {
    id: createId("pit", state.items.map((entry) => entry.id), now),
    projectId,
    title,
    note: (draft.note ?? "").trim(),
    status: "todo",
    previousStatus: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };
  return { ok: true, value: item, state: { ...state, items: [...state.items, item] } };
}

function applyStatus(item: ProjectItem, status: ProjectItemStatus, now: number): ProjectItem {
  if (item.status === status) return item;
  if (status === "done") {
    const previousStatus = item.status === "done"
      ? item.previousStatus
      : item.status as OpenProjectItemStatus;
    return {
      ...item,
      status,
      previousStatus,
      completedAt: Math.max(item.updatedAt, now),
      updatedAt: Math.max(item.updatedAt, now),
    };
  }
  return {
    ...item,
    status,
    previousStatus: null,
    completedAt: null,
    updatedAt: Math.max(item.updatedAt, now),
  };
}

function replaceItem(state: ProjectsState, index: number, item: ProjectItem): ProjectsState {
  const items = state.items.slice();
  items[index] = item;
  return { ...state, items };
}

export function updateItem(
  state: ProjectsState,
  id: string,
  draft: ProjectItemDraft,
  now = Date.now(),
): ProjectsMutationResult<ProjectItem> {
  const index = state.items.findIndex((item) => item.id === id);
  if (index < 0) return { ok: false, error: "itemNotFound" };
  const title = draft.title.trim();
  if (!title) return { ok: false, error: "itemTitleEmpty" };
  if (!isValidTimestamp(now)) return { ok: false, error: "saveFailed" };
  const current = state.items[index];
  const nextStatus = draft.status ?? current.status;
  let updated: ProjectItem = {
    ...current,
    title,
    note: (draft.note ?? current.note).trim(),
    updatedAt: Math.max(current.updatedAt, now),
  };
  if (nextStatus !== current.status) updated = applyStatus(updated, nextStatus, now);
  return {
    ok: true,
    value: updated,
    state: replaceItem(state, index, updated),
  };
}

export function deleteItem(state: ProjectsState, id: string): ProjectsMutationResult {
  if (!state.items.some((item) => item.id === id)) {
    return { ok: false, error: "itemNotFound" };
  }
  return { ok: true, state: { ...state, items: state.items.filter((item) => item.id !== id) } };
}

export function setItemStatus(
  state: ProjectsState,
  id: string,
  status: ProjectItemStatus,
  now = Date.now(),
): ProjectsMutationResult<ProjectItem> {
  const index = state.items.findIndex((item) => item.id === id);
  if (index < 0) return { ok: false, error: "itemNotFound" };
  if (!isValidTimestamp(now)) return { ok: false, error: "saveFailed" };
  const current = state.items[index];
  const updated = applyStatus(current, status, now);
  if (updated === current) return { ok: true, value: current, state };
  return { ok: true, value: updated, state: replaceItem(state, index, updated) };
}

/** A stale or cross-project selection must never result in a partial delete. */
export function deleteSelectedItems(
  state: ProjectsState,
  projectId: string,
  selected: readonly ProjectItem[],
): ProjectsMutationResult {
  const expected = new Map(selected.map((item) => [item.id, item]));
  if (!expected.size || expected.size !== selected.length) return { ok: false, error: "conflict" };
  const items: ProjectItem[] = [];
  for (const item of state.items) {
    const original = expected.get(item.id);
    if (!original) {
      items.push(item);
    } else {
      if (item.projectId !== projectId || !sameProjectItem(item, original)) return { ok: false, error: "conflict" };
      expected.delete(item.id);
    }
  }
  if (expected.size) return { ok: false, error: "itemNotFound" };
  return { ok: true, state: { ...state, items } };
}

export function sameProjectItem(a: ProjectItem, b: ProjectItem) {
  // Timestamps alone are insufficient for edits within the same millisecond.
  return a === b || (
    a.id === b.id && a.projectId === b.projectId && a.title === b.title && a.note === b.note
    && a.status === b.status && a.previousStatus === b.previousStatus && a.createdAt === b.createdAt
    && a.updatedAt === b.updatedAt && a.completedAt === b.completedAt
  );
}
