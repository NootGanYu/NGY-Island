import { isItemStatus, isOpenItemStatus, isValidTimestamp, resolveSelectedProjectId } from "./model.ts";
import type {
  Project,
  ProjectItem,
  ProjectsExportFile,
  ProjectsImportError,
  ProjectsImportResult,
  ProjectsState,
} from "./types.ts";

export const PROJECTS_EXPORT_APP = "fly-island-projects";
export const PROJECTS_EXPORT_VERSION = 1;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // Mirrors projects_transfer.rs.

function exceedsLimit(content: string): boolean {
  return content.length > MAX_FILE_BYTES || new TextEncoder().encode(content).length > MAX_FILE_BYTES;
}

export function createProjectsExport(
  state: ProjectsState,
  now = Date.now(),
): { exportedAt: string; content: string } {
  const exportedAt = new Date(now).toISOString();
  const file: ProjectsExportFile = {
    app: PROJECTS_EXPORT_APP,
    version: PROJECTS_EXPORT_VERSION,
    exportedAt,
    data: {
      projects: state.projects,
      items: state.items,
      selectedProjectId: resolveSelectedProjectId(state),
    },
  };
  const content = JSON.stringify(file);
  if (exceedsLimit(content)) throw new RangeError("Projects export is too large.");
  return { exportedAt, content };
}

/** A confirmed import can restore deleted rows. New identities keep the old
 * deletion markers effective for stale copies on other devices. */
export function restoreProjectIds(
  state: ProjectsState,
  removed: { projects: string[]; items: string[] } | undefined,
  importId: string,
): ProjectsState {
  if (!removed?.projects.length && !removed?.items.length) return state;
  const replacements = (rows: { id: string }[], deleted: string[]) => {
    const dead = new Set(deleted);
    const taken = new Set([...deleted, ...rows.map(({ id }) => id)]);
    const mapping = new Map<string, string>();
    let index = 0;
    for (const { id } of rows) {
      if (!dead.has(id)) continue;
      let next = importId + "-" + index++;
      while (taken.has(next)) next = importId + "-" + index++;
      mapping.set(id, next);
      taken.add(next);
    }
    return mapping;
  };
  const projects = replacements(state.projects, removed.projects);
  const items = replacements(state.items, removed.items);
  const restored = {
    projects: state.projects.map((p) => ({ ...p, id: projects.get(p.id) ?? p.id })),
    items: state.items.map((item) => ({
      ...item, id: items.get(item.id) ?? item.id, projectId: projects.get(item.projectId) ?? item.projectId,
    })),
    selectedProjectId: state.selectedProjectId && (projects.get(state.selectedProjectId) ?? state.selectedProjectId),
  };
  createProjectsExport(restored);
  return restored;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function invalid(error: ProjectsImportError): ProjectsImportResult {
  return { ok: false, error };
}

function parseExportedProject(value: unknown): Project | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.name !== "string" || typeof value.description !== "string") return null;
  if (!isValidTimestamp(value.createdAt) || !isValidTimestamp(value.updatedAt) || value.updatedAt < value.createdAt) return null;
  const id = value.id.trim();
  const name = value.name.trim();
  if (!id || !name) return null;
  return {
    id,
    name,
    description: value.description,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseExportedItem(value: unknown, projectIds: ReadonlySet<string>): ProjectItem | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.projectId !== "string" || typeof value.title !== "string") return null;
  if (typeof value.note !== "string" || !isItemStatus(value.status)) return null;
  if (!isValidTimestamp(value.createdAt) || !isValidTimestamp(value.updatedAt) || value.updatedAt < value.createdAt) return null;
  const id = value.id.trim();
  const title = value.title.trim();
  if (!id || !title || !projectIds.has(value.projectId)) return null;
  const done = value.status === "done";
  if (done) {
    if (!isValidTimestamp(value.completedAt) || value.completedAt < value.createdAt || value.completedAt > value.updatedAt) return null;
    if (value.previousStatus !== null && !isOpenItemStatus(value.previousStatus)) return null;
  } else if (value.previousStatus !== null || value.completedAt !== null) {
    return null;
  }
  return {
    id,
    projectId: value.projectId,
    title,
    note: value.note,
    status: value.status,
    previousStatus: done && isOpenItemStatus(value.previousStatus) ? value.previousStatus : null,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    completedAt: done ? value.completedAt as number : null,
  };
}

export function parseProjectsExport(content: string): ProjectsImportResult {
  if (exceedsLimit(content)) return invalid("tooLarge");
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return invalid("invalidJson");
  }
  if (!isRecord(value)) return invalid("invalidStructure");
  if (value.app !== PROJECTS_EXPORT_APP) return invalid("wrongApp");
  if (value.version !== PROJECTS_EXPORT_VERSION) return invalid("unsupportedVersion");
  if (typeof value.exportedAt !== "string" || !Number.isFinite(Date.parse(value.exportedAt))
    || new Date(value.exportedAt).toISOString() !== value.exportedAt) {
    return invalid("invalidStructure");
  }
  if (!isRecord(value.data)) return invalid("invalidStructure");
  const { projects: rawProjects, items: rawItems, selectedProjectId: rawSelected } = value.data;
  if (!Array.isArray(rawProjects) || !Array.isArray(rawItems)) return invalid("invalidStructure");

  const projects: Project[] = [];
  const projectIds = new Set<string>();
  for (const entry of rawProjects) {
    const project = parseExportedProject(entry);
    if (!project || projectIds.has(project.id)) return invalid("invalidStructure");
    projectIds.add(project.id);
    projects.push(project);
  }

  const items: ProjectItem[] = [];
  const itemIds = new Set<string>();
  for (const entry of rawItems) {
    const item = parseExportedItem(entry, projectIds);
    if (!item || itemIds.has(item.id)) return invalid("invalidStructure");
    itemIds.add(item.id);
    items.push(item);
  }

  if (rawSelected !== null && (typeof rawSelected !== "string" || !projectIds.has(rawSelected))) {
    return invalid("invalidStructure");
  }
  const state = { projects, items, selectedProjectId: rawSelected as string | null };
  // Canonicalization (e.g. filling an omitted selection) may grow the next backup.
  try {
    createProjectsExport(state);
  } catch {
    return invalid("tooLarge");
  }
  return {
    ok: true,
    exportedAt: value.exportedAt,
    state,
  };
}
