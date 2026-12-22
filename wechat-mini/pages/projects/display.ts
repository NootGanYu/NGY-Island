import type { MobileOperation, ProjectDetailResponse, ProjectItem, ProjectStatus, ProjectSummary } from "../../services/types";

export type DisplayProject = ProjectSummary & { progressPct: number; remainingCount: number };
export type DisplayItem = ProjectItem & { statusLabel: string };
export type FilterCounts = Record<"all" | ProjectStatus, number>;

const STATUS_LABELS: Record<ProjectStatus, string> = {
  todo: "待办",
  inProgress: "进行中",
  verify: "验证",
  done: "已完成",
};

export const STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string }> = [
  { value: "todo", label: "待办" },
  { value: "inProgress", label: "进行中" },
  { value: "verify", label: "验证" },
  { value: "done", label: "已完成" },
];

export const STATUS_FILTERS: Array<{ value: "all" | ProjectStatus; label: string }> = [
  { value: "all", label: "全部" },
  ...STATUS_OPTIONS,
];

export function statusLabel(status: ProjectStatus): string {
  return STATUS_LABELS[status] || status;
}

export function toDisplayProject(p: ProjectSummary): DisplayProject {
  const pct = p.totalCount > 0 ? Math.round((p.doneCount / p.totalCount) * 100) : 0;
  return { ...p, progressPct: pct, remainingCount: Math.max(0, p.totalCount - p.doneCount) };
}

export function countItemsByStatus(items: ProjectItem[]): FilterCounts {
  const counts: FilterCounts = { all: items.length, todo: 0, inProgress: 0, verify: 0, done: 0 };
  for (const item of items) {
    if (item.status in counts) counts[item.status] += 1;
  }
  return counts;
}

export function toDisplayItems(items: ProjectItem[], filter: "all" | ProjectStatus): DisplayItem[] {
  return items
    .filter((item) => filter === "all" || item.status === filter)
    .map((item) => ({ ...item, statusLabel: statusLabel(item.status) }));
}

export function projectDetailView(data: ProjectDetailResponse, filter: "all" | ProjectStatus) {
  const allItems = data.items || [];
  return {
    activeProject: toDisplayProject(data.project),
    allItems,
    filterCounts: countItemsByStatus(allItems),
    filteredItems: toDisplayItems(allItems, filter),
  };
}

// Pending changes stay in the queue. Never store the optimistic view as a server snapshot.
export function withPendingItems(data: ProjectDetailResponse, pending: MobileOperation[]): ProjectDetailResponse {
  const project = { ...data.project };
  const items = [...data.items];
  for (const op of pending) {
    if (op.entity === "project" && op.id === project.id) {
      Object.assign(project, op.changes);
    }
    if (op.entity !== "projectItem" || op.projectId !== project.id) continue;
    const i = items.findIndex(item => item.id === op.id);
    if (op.action === "delete" && i >= 0) items.splice(i, 1);
    if (op.action === "update" && i >= 0) items[i] = { ...items[i], ...op.changes };
    if (op.action === "create" && i < 0) items.unshift({
      id: op.id, projectId: project.id, title: String(op.changes?.title ?? ""),
      note: String(op.changes?.note ?? ""), status: (op.changes?.status as ProjectStatus) || "todo",
    });
  }
  project.totalCount = items.length;
  project.doneCount = items.filter(i => i.status === "done").length;
  return { project, items };
}
