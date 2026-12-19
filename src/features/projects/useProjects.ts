import { useSyncExternalStore } from "react";
import { loadNativePluginStates, useNativePlugins } from "../plugins";
import {
  addItem,
  addProject,
  deleteItem,
  deleteProject,
  deleteSelectedItems,
  setItemStatus,
  selectProject,
  updateItem,
  updateProject,
} from "./model.ts";
import {
  PROJECTS_STORAGE_KEY,
  createDefaultProjectsState,
  loadProjectsState,
  readProjectsForMutation,
  saveProjectsState,
} from "./storage.ts";
import { withPluginDataLock } from "../../lib/pluginDataLock.ts";
import { loadSyncBaseline } from "../todo-sync";
import { restoreProjectIds } from "./transfer.ts";
import type {
  Project,
  ProjectDraft,
  ProjectItem,
  ProjectItemDraft,
  ProjectItemStatus,
  ProjectsMutationResult,
  ProjectsState,
} from "./types.ts";

let current: ProjectsState | null = null;
const listeners = new Set<() => void>();

function snapshot(): ProjectsState {
  current ??= loadProjectsState();
  return current;
}

function publish(next: ProjectsState) {
  if (current && JSON.stringify(current) === JSON.stringify(next)) return;
  current = next;
  listeners.forEach((listener) => listener());
}

function reread() {
  publish(loadProjectsState());
}

function onStorage(event: StorageEvent) {
  if (event.key === null || event.key === PROJECTS_STORAGE_KEY) reread();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", reread);
    document.documentElement.addEventListener("pointerenter", reread);
    reread();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", reread);
      document.documentElement.removeEventListener("pointerenter", reread);
    }
  };
}

function changed(previous: unknown, next: unknown) {
  return JSON.stringify(previous) !== JSON.stringify(next);
}

async function commitMutation<T = void>(
  mutate: (state: ProjectsState) => ProjectsMutationResult<T>,
  original?: Project | ProjectItem,
): Promise<ProjectsMutationResult<T>> {
  const importId = current?.importId;
  const failure = { ok: false, error: "saveFailed" } as const;
  try {
    return await withPluginDataLock<ProjectsMutationResult<T>>(() => {
      if (!loadNativePluginStates().enabled.projects) return failure;
      const latest = readProjectsForMutation();
      if (!latest) return failure;
      const record = original && ("projectId" in original ? latest.items : latest.projects)
        .find((entry) => entry.id === original.id);
      // An import can reuse every id. A draft from the old dataset cannot be replayed on it.
      if (latest.importId !== importId || (record && changed(original, record))) {
        publish(latest);
        return { ok: false, error: "conflict" };
      }
      const result = mutate(latest);
      if (!result.ok || result.state === latest) {
        publish(latest);
        return result;
      }
      if (!saveProjectsState(result.state)) return failure;
      current = result.state;
      listeners.forEach((listener) => listener());
      return result;
    });
  } catch {
    return failure;
  }
}

const DISABLED_STATE: ProjectsState = createDefaultProjectsState();
const noSubscription = () => () => {};
const disabledSnapshot = () => DISABLED_STATE;
const pausedSnapshot = () => current ?? DISABLED_STATE;

/** Reactive project state, synchronized across windows while the plugin is installed and enabled. */
export function useProjects(active = true) {
  const installed = useNativePlugins().projects;
  const read = !installed ? disabledSnapshot : active ? snapshot : pausedSnapshot;
  const state = useSyncExternalStore(installed && active ? subscribe : noSubscription, read, read);
  return { installed, state };
}

export function addProjectMutation(draft: ProjectDraft) {
  return commitMutation<Project>((state) => addProject(state, draft));
}

export function updateProjectMutation(project: Project, draft: ProjectDraft) {
  return commitMutation<Project>((state) => updateProject(state, project.id, draft), project);
}

export function selectProjectMutation(id: string) {
  return commitMutation((state) => selectProject(state, id));
}

export function deleteProjectMutation(project: Project) {
  return commitMutation((state) => deleteProject(state, project.id), project);
}

export function addProjectItemMutation(projectId: string, draft: ProjectItemDraft) {
  return commitMutation<ProjectItem>((state) => addItem(state, projectId, draft));
}

export function updateProjectItemMutation(item: ProjectItem, draft: ProjectItemDraft) {
  return commitMutation<ProjectItem>((state) => updateItem(state, item.id, draft), item);
}

export function deleteProjectItemMutation(item: ProjectItem) {
  return commitMutation((state) => deleteItem(state, item.id), item);
}

export function setProjectItemStatusMutation(item: ProjectItem, status: ProjectItemStatus) {
  return commitMutation<ProjectItem>((state) => setItemStatus(state, item.id, status), item);
}

export function deleteSelectedProjectItemsMutation(projectId: string, selected: readonly ProjectItem[]) {
  return commitMutation((state) => deleteSelectedItems(state, projectId, selected));
}

export function replaceProjectsStateMutation(next: ProjectsState) {
  return commitMutation(() => {
    const importId = crypto.randomUUID?.() ?? Date.now() + "-" + Math.random();
    const restored = restoreProjectIds(next, loadSyncBaseline()?.snapshot.plugins?.removed, importId);
    return { ok: true, state: { ...restored, importId } };
  });
}
