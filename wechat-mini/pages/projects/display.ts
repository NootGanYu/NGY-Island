import type { ProjectDetailResponse, ProjectItem, ProjectStatus, ProjectSummary } from "../../services/types";

export type DisplayProject = ProjectSummary & { progressPct: number };
export type DisplayItem = ProjectItem & { statusLabel: string };

const STATUS_LABELS: Record<ProjectStatus, string> = {
  todo: "待开始",
  inProgress: "进行中",
  verify: "待验证",
  done: "已完成",
};

export const STATUS_CYCLE: ProjectStatus[] = ["todo", "inProgress", "verify", "done"];

export const STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string }> = [
  { value: "todo", label: "待开始" },
  { value: "inProgress", label: "进行中" },
  { value: "verify", label: "待验证" },
  { value: "done", label: "已完成" },
];

export const STATUS_FILTERS: Array<{ value: "all" | ProjectStatus; label: string }> = [
  { value: "all", label: "全部" },
  ...STATUS_OPTIONS,
];

export function toDisplayProject(p: ProjectSummary): DisplayProject {
  const pct = p.totalCount > 0 ? Math.round((p.doneCount / p.totalCount) * 100) : 0;
  return { ...p, progressPct: pct };
}

export function toDisplayItems(items: ProjectItem[], filter: "all" | ProjectStatus): DisplayItem[] {
  return items
    .filter((item) => filter === "all" || item.status === filter)
    .map((item) => ({ ...item, statusLabel: STATUS_LABELS[item.status] || item.status }));
}

export function projectDetailView(data: ProjectDetailResponse, filter: "all" | ProjectStatus) {
  const allItems = data.items || [];
  return {
    activeProject: data.project,
    allItems,
    filteredItems: toDisplayItems(allItems, filter),
  };
}
