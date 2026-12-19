import { readJson, readStoredString, removeItem, writeJson } from "../../lib/storage.ts";
import { isItemStatus, isOpenItemStatus, isValidTimestamp, sortProjects } from "./model.ts";
import type { Project, ProjectItem, ProjectItemStatus, ProjectsState } from "./types.ts";

export const PROJECTS_STORAGE_KEY = "fly-island-projects";
export const PROJECT_FILTERS_STORAGE_KEY = "fly-island-project-filters";

/** Only the island owns these preferences. A replacement import can reuse project IDs. */
export function loadProjectFilters(state: ProjectsState) {
  const filters = new Map<string, ProjectItemStatus>();
  if (!state.projects.length) return filters;
  const raw = readJson(PROJECT_FILTERS_STORAGE_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return filters;
  const { importId, byProject } = raw as Record<string, unknown>;
  if (importId !== state.importId || !byProject || typeof byProject !== "object" || Array.isArray(byProject)) {
    return filters;
  }
  for (const { id } of state.projects) {
    const status = (byProject as Record<string, unknown>)[id];
    if (isItemStatus(status)) filters.set(id, status);
  }
  return filters;
}

export function saveProjectFilters(filters: ReadonlyMap<string, ProjectItemStatus>, importId?: string) {
  if (!filters.size) return removeItem(PROJECT_FILTERS_STORAGE_KEY);
  return writeJson(PROJECT_FILTERS_STORAGE_KEY, { importId, byProject: Object.fromEntries(filters) });
}

export function createDefaultProjectsState(): ProjectsState {
  return { projects: [], items: [], selectedProjectId: null };
}

function normalizeProject(value: unknown): Project | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) return null;
  if (!isValidTimestamp(raw.createdAt) || !isValidTimestamp(raw.updatedAt)) return null;
  return {
    id,
    name,
    description: typeof raw.description === "string" ? raw.description : "",
    createdAt: raw.createdAt,
    updatedAt: Math.max(raw.createdAt, raw.updatedAt),
  };
}

function normalizeItem(value: unknown, projectIds: ReadonlySet<string>): ProjectItem | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) return null;
  const projectId = typeof raw.projectId === "string" ? raw.projectId : "";
  if (!projectIds.has(projectId)) return null;
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) return null;
  if (!isItemStatus(raw.status)) return null;
  if (!isValidTimestamp(raw.createdAt) || !isValidTimestamp(raw.updatedAt)) return null;
  const done = raw.status === "done";
  return {
    id,
    projectId,
    title,
    note: typeof raw.note === "string" ? raw.note : "",
    status: raw.status,
    previousStatus: done && isOpenItemStatus(raw.previousStatus) ? raw.previousStatus : null,
    createdAt: raw.createdAt,
    updatedAt: Math.max(raw.createdAt, raw.updatedAt),
    completedAt: done ? Math.max(raw.createdAt,
      isValidTimestamp(raw.completedAt) ? Math.min(raw.completedAt, raw.updatedAt) : raw.updatedAt) : null,
  };
}

export function normalizeProjectsState(value: unknown): ProjectsState {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return createDefaultProjectsState();
  }
  const raw = value as Record<string, unknown>;
  const projects: Project[] = [];
  const seenProjectIds = new Set<string>();
  if (Array.isArray(raw.projects)) {
    for (const entry of raw.projects) {
      const project = normalizeProject(entry);
      if (!project || seenProjectIds.has(project.id)) continue;
      seenProjectIds.add(project.id);
      projects.push(project);
    }
  }
  const items: ProjectItem[] = [];
  const seenItemIds = new Set<string>();
  if (Array.isArray(raw.items)) {
    for (const entry of raw.items) {
      const item = normalizeItem(entry, seenProjectIds);
      if (!item || seenItemIds.has(item.id)) continue;
      seenItemIds.add(item.id);
      items.push(item);
    }
  }
  const rawSelected = typeof raw.selectedProjectId === "string" ? raw.selectedProjectId : null;
  const selectedProjectId = rawSelected && seenProjectIds.has(rawSelected)
    ? rawSelected
    : sortProjects(projects)[0]?.id ?? null;
  const state: ProjectsState = { projects, items, selectedProjectId };
  if (typeof raw.importId === "string" && raw.importId) state.importId = raw.importId;
  return state;
}

export function loadProjectsState(): ProjectsState {
  return normalizeProjectsState(readJson(PROJECTS_STORAGE_KEY));
}

export function saveProjectsState(state: ProjectsState): boolean {
  return writeJson(PROJECTS_STORAGE_KEY, state);
}

/** Never commit over unreadable storage as though it were a new installation. */
export function readProjectsForMutation(): ProjectsState | null {
  const text = readStoredString(PROJECTS_STORAGE_KEY);
  if (text === null) return createDefaultProjectsState();
  if (text === undefined) return null;
  try {
    const value = JSON.parse(text);
    if (!Array.isArray(value?.projects) || !Array.isArray(value?.items)) return null;
    return normalizeProjectsState(value);
  } catch {
    return null;
  }
}
