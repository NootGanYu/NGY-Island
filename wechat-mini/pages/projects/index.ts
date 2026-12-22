import { ApiError, fetchProjectDetail, fetchProjects } from "../../services/api";
import { loadSession, readCache, replaceView } from "../../services/cache";
import { generateClientId } from "../../services/date";
import { confirmDelete, edits, type Input, type Tap } from "../../services/editor";
import { loadPendingOps } from "../../services/queue";
import { drainQueue, queueAndSync, reportRefresh, subscribeSyncState } from "../../services/sync";
import type {
  MobileOperation, ProjectDetailResponse, ProjectItem, ProjectsResponse, ProjectStatus, SyncBadgeState,
} from "../../services/types";
import {
  ALL_PROJECTS_ID, STATUS_FILTERS, STATUS_OPTIONS, allProjectsView, countItemsByStatus,
  projectDetailView, statusLabel, toDisplayItems, toDisplayProject, withPendingItems,
  type DisplayItem, type DisplayProject, type FilterCounts,
} from "./display";

const recent = "project_recent";
const emptyCounts: FilterCounts = { all: 0, todo: 0, inProgress: 0, verify: 0, done: 0 };
const empty = {
  activeProject: null as DisplayProject | null,
  allItems: [] as ProjectItem[],
  filteredItems: [] as DisplayItem[],
  filterCounts: emptyCounts,
  progressDone: 0,
  progressTotal: 0,
  progressPct: 0,
};
let unsubscribe: (() => void) | null = null;
let list: ProjectsResponse | null = null;
let version = 0;

function tabViewId(projects: DisplayProject[], selected: string): string {
  if (selected === ALL_PROJECTS_ID) return "proj-tab-all";
  const index = projects.findIndex(p => p.id === selected);
  return index >= 0 ? `proj-tab-${index}` : "proj-tab-all";
}

function sumRemaining(projects: DisplayProject[]): number {
  return projects.reduce((sum, p) => sum + p.remainingCount, 0);
}

function namesMap(projects: DisplayProject[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const p of projects) map[p.id] = p.name;
  return map;
}

Page({
  data: {
    allId: ALL_PROJECTS_ID,
    allItems: [] as ProjectItem[], filteredItems: [] as DisplayItem[],
    filterCounts: emptyCounts as FilterCounts,
    selected: ALL_PROJECTS_ID, selectedViewId: "proj-tab-all", isAllSelected: true,
    allRemainingCount: 0,
    progressDone: 0, progressTotal: 0, progressPct: 0,
    projects: [] as DisplayProject[], activeProject: null as DisplayProject | null,
    projectNames: {} as Record<string, string>,
    statusFilter: "all" as "all" | ProjectStatus, filters: STATUS_FILTERS, statuses: STATUS_OPTIONS,
    syncBadge: "synced" as SyncBadgeState, pendingCount: 0, conflictCount: 0,
    sheet: "", loading: true, busy: false, error: "",
    editingProject: null as DisplayProject | null, editingItem: null as ProjectItem | null,
    targetProjectId: "",
    detailProjectName: "", detailStatusLabel: "",
    title: "", note: "", status: "todo" as ProjectStatus,
  },

  onLoad(options) {
    const selected = options.id ? decodeURIComponent(options.id) : ALL_PROJECTS_ID;
    this.setData({
      selected,
      isAllSelected: selected === ALL_PROJECTS_ID,
      selectedViewId: selected === ALL_PROJECTS_ID ? "proj-tab-all" : "",
    });
  },

  onShow() {
    if (!loadSession()) return wx.reLaunch({ url: "/pages/login/index" });
    unsubscribe?.();
    unsubscribe = subscribeSyncState(({ badge, pendingCount, conflictCount }) => {
      this.setData({ syncBadge: badge, pendingCount, conflictCount });
    }, async () => {
      if (!this.data.sheet && !this.data.busy) await this.loadData();
    });
    void this.loadData();
  },

  onHide() {
    ++version;
    unsubscribe?.();
    unsubscribe = null;
  },

  onUnload() {
    this.onHide();
    list = null;
  },

  async onPullDownRefresh() {
    try {
      await drainQueue();
      if (!this.data.sheet) await this.loadData();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  applyDetail(data: ProjectDetailResponse) {
    const detail = withPendingItems(data, loadPendingOps());
    const view = projectDetailView(detail, this.data.statusFilter);
    const projects = this.data.projects.map(p => p.id === detail.project.id ? view.activeProject : p);
    this.setData({
      ...view,
      projects,
      projectNames: namesMap(projects),
      selected: detail.project.id,
      isAllSelected: false,
      selectedViewId: tabViewId(projects, detail.project.id),
      allRemainingCount: sumRemaining(projects),
      progressDone: view.activeProject.doneCount,
      progressTotal: view.activeProject.totalCount,
      progressPct: view.activeProject.progressPct,
      loading: false,
    });
  },

  applyAll(projects: DisplayProject[], details: ProjectDetailResponse[]) {
    const view = allProjectsView(projects, details, this.data.statusFilter, loadPendingOps());
    this.setData({
      projects: view.projects,
      activeProject: null,
      allItems: view.allItems,
      filteredItems: view.filteredItems,
      filterCounts: view.filterCounts,
      projectNames: view.projectNames,
      selected: ALL_PROJECTS_ID,
      isAllSelected: true,
      selectedViewId: "proj-tab-all",
      allRemainingCount: sumRemaining(view.projects),
      progressDone: view.summary.doneCount,
      progressTotal: view.summary.totalCount,
      progressPct: view.summary.progressPct,
      loading: false,
    });
  },

  async loadData() {
    const request = ++version;
    const saved = readCache<ProjectDetailResponse>(recent);
    const { selected } = this.data;
    const isAll = selected === ALL_PROJECTS_ID;
    if (!isAll && saved && saved.project.id === selected && !this.data.activeProject) this.applyDetail(saved);
    let online = true;
    try {
      const response = await fetchProjects(list ?? undefined);
      if (request !== version) return;
      if (response.data) list = response.data;
    } catch {
      if (request !== version || !loadSession()) return;
      online = false;
      reportRefresh(false);
    }
    const projects = (online ? list?.projects || [] : saved ? [saved.project] : []).map(toDisplayProject);
    const local = new Set<string>();
    for (const op of loadPendingOps()) {
      if (op.entity !== "project" || op.action !== "create" || projects.some(p => p.id === op.id)) continue;
      projects.unshift(toDisplayProject({
        id: op.id, name: String(op.changes?.name), description: String(op.changes?.description || ""),
        doneCount: 0, totalCount: 0,
      }));
      local.add(op.id);
    }
    this.setData({
      projects,
      projectNames: namesMap(projects),
      allRemainingCount: sumRemaining(projects),
      isAllSelected: isAll,
      selectedViewId: tabViewId(projects, selected),
      error: online ? "" : "离线时只能查看最近的项目和未上传的修改",
    });

    if (!projects.length) {
      if (online) reportRefresh(true);
      this.setData({
        ...empty, loading: false, isAllSelected: isAll, selectedViewId: isAll ? "proj-tab-all" : "",
        error: online ? "" : "无法加载项目，点此重试",
      });
      return;
    }

    if (isAll) {
      if (!online) {
        this.applyAll(projects, saved ? [saved] : []);
        return;
      }
      const remoteProjects = projects.filter(p => !local.has(p.id));
      const results = await Promise.allSettled(
        remoteProjects.map(p => fetchProjectDetail(p.id, saved?.project.id === p.id ? saved : undefined)),
      );
      if (request !== version) return;
      const details: ProjectDetailResponse[] = [];
      const deleted = new Set<string>();
      let failed = 0;
      results.forEach((res, idx) => {
        const proj = remoteProjects[idx];
        if (res.status === "fulfilled") {
          const data = res.value.data || (saved?.project.id === proj.id ? saved : null);
          if (data) details.push(data);
        } else if (res.reason instanceof ApiError && res.reason.statusCode === 404) {
          deleted.add(proj.id);
        } else {
          failed += 1;
          if (saved?.project.id === proj.id) details.push(saved);
        }
      });
      const visibleProjects = deleted.size ? projects.filter(p => !deleted.has(p.id)) : projects;
      if (deleted.size) list = null;
      this.applyAll(visibleProjects, details);
      if (failed > 0 && details.length === 0 && remoteProjects.length > 0) {
        this.setData({ error: "项目详情更新失败，点此重试" });
        reportRefresh(false);
      } else {
        if (failed > 0) this.setData({ error: "部分项目详情更新失败，点此重试" });
        reportRefresh(failed === 0);
      }
      return;
    }

    const project = projects.find(p => p.id === selected);
    if (!project) {
      if (online) reportRefresh(true);
      if (online && selected) replaceView("project", recent, null);
      this.setData({
        ...empty, loading: false, selected: online ? "" : selected, selectedViewId: "",
        sheet: projects.length && online ? "choose" : "",
        error: online ? (selected ? "项目已不存在，请重新选择" : "") : "无法加载此项目，点此重试",
      });
      return;
    }
    if (local.has(project.id)) return this.applyDetail({ project, items: [] });
    if (!online) {
      if (saved && saved.project.id === project.id) this.applyDetail(saved);
      return;
    }
    const cached = saved?.project.id === project.id ? saved : undefined;
    try {
      const { data } = await fetchProjectDetail(project.id, cached);
      if (request !== version) return;
      if (data) replaceView("project", recent, data);
      if (data || cached) this.applyDetail((data || cached)!);
      reportRefresh(true);
    } catch (error) {
      if (request !== version) return;
      if (error instanceof ApiError && error.statusCode === 404) {
        replaceView("project", recent, null);
        this.setData({
          ...empty, loading: false, selected: "", selectedViewId: "", sheet: "choose",
          error: "项目已不存在，请重新选择",
          projects: projects.filter(p => p.id !== project.id),
        });
        list = null;
        return;
      }
      this.setData({ error: "项目详情更新失败，点此重试", loading: false });
      reportRefresh(false);
    }
  },

  onSyncDetails() { wx.switchTab({ url: "/pages/mine/index" }); },
  noop() {},
  close() { if (!this.data.busy) this.setData({ sheet: "", editingItem: null, editingProject: null }); },
  choose() { ++version; this.setData({ sheet: "choose" }); },
  selectProject(event: Tap) {
    const id = event.currentTarget.dataset.id;
    this.close();
    if (!id) return;
    if (id === this.data.selected && (id === ALL_PROJECTS_ID ? this.data.isAllSelected : Boolean(this.data.activeProject))) {
      return;
    }
    const isAll = id === ALL_PROJECTS_ID;
    this.setData({
      ...empty,
      selected: id,
      isAllSelected: isAll,
      selectedViewId: tabViewId(this.data.projects, id),
      loading: true,
      statusFilter: "all",
    });
    void this.loadData();
  },
  filter(event: Tap) {
    const statusFilter = event.currentTarget.dataset.status as "all" | ProjectStatus;
    const names = this.data.isAllSelected ? this.data.projectNames : undefined;
    this.setData({
      statusFilter,
      filterCounts: countItemsByStatus(this.data.allItems),
      filteredItems: toDisplayItems(this.data.allItems, statusFilter, names),
    });
  },

  openProject(event: Tap) {
    ++version;
    const project = event.currentTarget.dataset.edit ? this.data.activeProject : null;
    this.setData({
      sheet: "project", editingProject: project, title: project?.name || "", note: project?.description || "",
    });
  },
  openItem(event: Tap) {
    const { id, mode } = event.currentTarget.dataset;
    const item = this.data.allItems.find(i => i.id === id) || null;
    if (id && !item) return;
    ++version;
    const nextSheet = mode === "status" ? "status" : mode === "detail" && item ? "detail" : "item";
    const nextStatus = item?.status || "todo";
    const targetProjectId = item?.projectId || this.data.activeProject?.id || this.data.projects[0]?.id || "";
    const detailProjectName = item
      ? (this.data.projectNames[item.projectId] || this.data.activeProject?.name || "")
      : (this.data.activeProject?.name || "");
    this.setData({
      sheet: nextSheet,
      editingItem: item,
      targetProjectId,
      detailProjectName,
      detailStatusLabel: statusLabel(nextStatus),
      title: item?.title || "", note: item?.note || "", status: nextStatus,
    });
  },
  onSelectTargetProject(event: Tap) {
    const id = event.currentTarget.dataset.id;
    if (id && this.data.projects.some(p => p.id === id)) {
      this.setData({ targetProjectId: id });
    }
  },
  editFromDetail() {
    const item = this.data.editingItem;
    if (!item) return;
    this.setData({
      sheet: "item", title: item.title, note: item.note || "", status: item.status,
      targetProjectId: item.projectId,
    });
  },
  onTitle(event: Input) { this.setData({ title: event.detail.value }); },
  onNote(event: Input) { this.setData({ note: event.detail.value }); },
  onStatus(event: Tap) {
    const status = event.currentTarget.dataset.status as ProjectStatus;
    if (!STATUS_OPTIONS.some(option => option.value === status)) return;
    this.setData({ status });
    if (this.data.sheet === "status") void this.saveItem();
  },

  async submit(op: Omit<MobileOperation, "operationId" | "createdAt">) {
    if (this.data.busy) return;
    if (op.action === "update" && !Object.keys(op.changes || {}).length) return this.close();
    this.setData({ busy: true });
    try {
      if (!await queueAndSync(op)) return;
      this.setData({ sheet: "", editingProject: null, editingItem: null });
      if (op.entity === "project" && op.action === "create") {
        this.setData({
          ...empty, selected: op.id, isAllSelected: false, loading: true, statusFilter: "all",
        });
      }
      const newStatus = op.changes?.status;
      if (op.entity === "projectItem" && (op.action === "create" || (newStatus && newStatus !== this.data.statusFilter))) {
        this.setData({ statusFilter: "all" });
      }
      await this.loadData();
    } finally {
      this.setData({ busy: false });
    }
  },

  saveProject() {
    const { editingProject: project, title, note } = this.data;
    const values = { name: title.trim(), description: note.trim() };
    if (!values.name) return wx.showToast({ title: "请输入项目名称", icon: "none" });
    void this.submit({
      entity: "project", action: project ? "update" : "create", id: project?.id || generateClientId("proj"),
      ...(project ? edits(project, values) : { changes: values }), label: values.name,
    });
  },

  async saveItem() {
    const { activeProject, editingItem: item, targetProjectId, title, note, status, sheet } = this.data;
    const projectId = item ? item.projectId : (activeProject?.id || targetProjectId);
    if (!projectId) return;
    if (!item && activeProject && projectId !== activeProject.id) return;
    const values = { title: title.trim(), note: note.trim(), status };
    if (!values.title) return wx.showToast({ title: "请输入事项标题", icon: "none" });
    const fields = item ? edits(item, sheet === "status" ? { status } : values)
      : { changes: { ...values, projectId } };
    await this.submit({
      entity: "projectItem", action: item ? "update" : "create", id: item?.id || generateClientId("pitem"),
      projectId, ...fields, label: values.title,
    });
  },

  async deleteItem() {
    const { editingItem: item, busy } = this.data;
    if (!item || busy || !await confirmDelete("删除事项", item.title)) return;
    await this.submit({
      entity: "projectItem", action: "delete", id: item.id, projectId: item.projectId, label: item.title,
    });
  },
});
