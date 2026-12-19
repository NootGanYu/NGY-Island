export type ProjectItemStatus = "todo" | "inProgress" | "verify" | "done";

export type ProjectItemFilter = "all" | ProjectItemStatus;

export type OpenProjectItemStatus = Exclude<ProjectItemStatus, "done">;

export type Project = {
  id: string;
  name: string;
  description: string;
  /** Unix milliseconds. */
  createdAt: number;
  updatedAt: number;
};

export type ProjectItem = {
  id: string;
  projectId: string;
  title: string;
  note: string;
  status: ProjectItemStatus;
  /** The open status held before the item was completed; null while not completed. */
  previousStatus: OpenProjectItemStatus | null;
  createdAt: number;
  updatedAt: number;
  /** Unix milliseconds while completed; null otherwise. */
  completedAt: number | null;
};

export type ProjectsState = {
  /** Local replacement marker. Never included in exported data. */
  importId?: string;
  projects: Project[];
  items: ProjectItem[];
  selectedProjectId: string | null;
};

export type ProjectDraft = {
  name: string;
  description?: string;
};

export type ProjectItemDraft = {
  title: string;
  note?: string;
  status?: ProjectItemStatus;
};

export type ProjectsError =
  | "projectNameEmpty"
  | "itemTitleEmpty"
  | "projectNotFound"
  | "itemNotFound"
  | "conflict"
  | "saveFailed";

export type ProjectsMutationResult<T = void> =
  | ({ ok: true; state: ProjectsState } & (T extends void ? object : { value: T }))
  | { ok: false; error: ProjectsError };

export type ProjectProgress = {
  total: number;
  completed: number;
  remaining: number;
};

export type ProjectsImportError = "tooLarge" | "invalidJson" | "wrongApp" | "unsupportedVersion" | "invalidStructure";

export type ProjectsExportFile = {
  app: "fly-island-projects";
  version: 1;
  exportedAt: string;
  data: ProjectsState;
};

export type ProjectsImportResult =
  | { ok: true; exportedAt: string; state: ProjectsState }
  | { ok: false; error: ProjectsImportError };
