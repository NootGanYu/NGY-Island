import { fetchProjectDetail, fetchProjects } from "../../services/api";
import { loadSession, readCache, writeCache } from "../../services/cache";
import { generateClientId } from "../../services/date";
import { drainQueue, queueAndSync, subscribeSyncState } from "../../services/sync";
import type {
  ProjectDetailResponse,
  ProjectItem,
  ProjectsResponse,
  ProjectStatus,
  ProjectSummary,
  SyncBadgeState,
} from "../../services/types";

import {
  STATUS_CYCLE, STATUS_FILTERS, STATUS_OPTIONS, toDisplayItems, toDisplayProject, projectDetailView,
  type DisplayItem, type DisplayProject,
} from "./display";

let unsubscribe: (() => void) | null = null;

Page({
  data: {
    projects: [] as DisplayProject[],
    activeProject: null as ProjectSummary | null,
    allItems: [] as ProjectItem[],
    filteredItems: [] as DisplayItem[],
    statusFilter: "all" as "all" | ProjectStatus,
    statusFilters: STATUS_FILTERS,
    statusOptions: STATUS_OPTIONS,
    syncBadge: "synced" as SyncBadgeState,
    pendingCount: 0,
    conflictCount: 0,
    showProjectEditor: false,
    editingProjectId: "",
    projectFormName: "",
    projectFormDesc: "",
    showItemEditor: false,
    editingItemId: "",
    editingItem: null as ProjectItem | null,
    itemFormTitle: "",
    itemFormNote: "",
    itemFormStatus: "todo" as ProjectStatus,
  },

  async loadProjects() {
    const cached = readCache<ProjectsResponse>("projects_list");
    if (cached) this.setData({ projects: (cached.projects || []).map(toDisplayProject) });
    try {
      const res = await fetchProjects();
      if (!res.notModified && res.data) {
        writeCache("projects_list", res.data);
        this.setData({ projects: (res.data.projects || []).map(toDisplayProject) });
      }
    } catch {
      // Offline: keep cached list.
    }
  },

  async loadProjectDetail(projectId: string) {
    const cacheName = `project_detail_${projectId}`;
    const cached = readCache<ProjectDetailResponse>(cacheName);
    if (cached) this.setData(projectDetailView(cached, this.data.statusFilter));
    try {
      const res = await fetchProjectDetail(projectId);
      if (!res.notModified && res.data) {
        writeCache(cacheName, res.data);
        if (this.data.activeProject?.id !== projectId) return;
        this.setData(projectDetailView(res.data, this.data.statusFilter));
      }
    } catch {
      // Offline or newly created local project: keep current detail view.
    }
  },

  onShow() {
    if (!loadSession()) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    if (unsubscribe) unsubscribe();
    unsubscribe = subscribeSyncState((state) => {
      this.setData({
        syncBadge: state.badge,
        pendingCount: state.pendingCount,
        conflictCount: state.conflictCount,
      });
    }, async () => {
      if (!this.data.showProjectEditor && !this.data.showItemEditor) await this.loadCurrent();
    });
    void this.loadCurrent();
  },

  loadCurrent() {
    const project = this.data.activeProject;
    return project ? this.loadProjectDetail(project.id) : this.loadProjects();
  },

  onUnload() {
    this.onHide();
  },

  onHide() {
    unsubscribe?.();
    unsubscribe = null;
  },

  async onPullDownRefresh() {
    await this.onManualSync();
    wx.stopPullDownRefresh();
  },

  async onManualSync() {
    await drainQueue();
    await this.loadCurrent();
  },

  onSelectProject(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const found = this.data.projects.find((p) => p.id === id);
    if (!found) return;
    this.setData({
      activeProject: found,
      statusFilter: "all",
      allItems: [],
      filteredItems: [],
    });
    void this.loadProjectDetail(found.id);
  },

  onBackToList() {
    this.setData({ activeProject: null, allItems: [], filteredItems: [] });
    void this.loadProjects();
  },

  onSwitchStatusFilter(event: WechatMiniprogram.CustomEvent) {
    const status = event.currentTarget.dataset.status as "all" | ProjectStatus;
    if (!status) return;
    this.setData({
      statusFilter: status,
      filteredItems: toDisplayItems(this.data.allItems, status),
    });
  },

  noop() {},

  onOpenCreateProject() {
    this.setData({
      showProjectEditor: true,
      editingProjectId: "",
      projectFormName: "",
      projectFormDesc: "",
    });
  },

  onOpenEditProject() {
    const proj = this.data.activeProject;
    if (!proj) return;
    this.setData({
      showProjectEditor: true,
      editingProjectId: proj.id,
      projectFormName: proj.name,
      projectFormDesc: proj.description || "",
    });
  },

  onCloseProjectEditor() {
    this.setData({ showProjectEditor: false });
  },

  onProjectNameInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ projectFormName: event.detail.value });
  },

  onProjectDescInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ projectFormDesc: event.detail.value });
  },

  async onSaveProject() {
    const name = this.data.projectFormName.trim();
    const description = this.data.projectFormDesc.trim();
    if (!name) {
      wx.showToast({ title: "请输入项目名称", icon: "none" });
      return;
    }
    if (this.data.editingProjectId && this.data.activeProject) {
      const prev = this.data.activeProject;
      const base: Record<string, unknown> = {};
      const changes: Record<string, unknown> = {};
      if (prev.name !== name) {
        base.name = prev.name;
        changes.name = name;
      }
      if ((prev.description || "") !== description) {
        base.description = prev.description || "";
        changes.description = description;
      }
      if (Object.keys(changes).length > 0) {
        this.setData({ activeProject: { ...prev, name, description } });
        await queueAndSync({
          entity: "project",
          action: "update",
          id: prev.id,
          base,
          changes,
          label: name,
        });
      }
      this.setData({ showProjectEditor: false });
      void this.loadProjectDetail(prev.id);
      return;
    }

    const id = generateClientId("proj");
    const created: ProjectSummary = {
      id,
      name,
      description,
      doneCount: 0,
      totalCount: 0,
    };
    this.setData({
      showProjectEditor: false,
      projects: [toDisplayProject(created), ...this.data.projects],
      activeProject: created,
      allItems: [],
      filteredItems: [],
    });
    await queueAndSync({
      entity: "project",
      action: "create",
      id,
      changes: { name, description },
      label: name,
    });
    void this.loadProjectDetail(id);
  },

  onOpenCreateItem() {
    this.setData({
      showItemEditor: true,
      editingItemId: "",
      editingItem: null,
      itemFormTitle: "",
      itemFormNote: "",
      itemFormStatus: "todo",
    });
  },

  onOpenEditItem(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const item = this.data.allItems.find((i) => i.id === id);
    if (!item) return;
    this.setData({
      showItemEditor: true,
      editingItemId: item.id,
      editingItem: item,
      itemFormTitle: item.title,
      itemFormNote: item.note || "",
      itemFormStatus: item.status,
    });
  },

  onCloseItemEditor() {
    this.setData({ showItemEditor: false });
  },

  onItemTitleInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ itemFormTitle: event.detail.value });
  },

  onItemNoteInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ itemFormNote: event.detail.value });
  },

  onItemStatusPick(event: WechatMiniprogram.CustomEvent) {
    const status = event.currentTarget.dataset.status as ProjectStatus;
    if (status) this.setData({ itemFormStatus: status });
  },

  async onCycleItemStatus(event: WechatMiniprogram.CustomEvent) {
    const id = event.currentTarget.dataset.id;
    const proj = this.data.activeProject;
    const item = this.data.allItems.find((i) => i.id === id);
    if (!proj || !item) return;
    const idx = STATUS_CYCLE.indexOf(item.status);
    const nextStatus = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
    const nextItems = this.data.allItems.map((i) =>
      i.id === id ? { ...i, status: nextStatus } : i,
    );
    this.setData({
      allItems: nextItems,
      filteredItems: toDisplayItems(nextItems, this.data.statusFilter),
    });
    await queueAndSync({
      entity: "projectItem",
      action: "update",
      id: item.id,
      projectId: proj.id,
      base: { status: item.status },
      changes: { status: nextStatus },
      label: item.title,
    });
    void this.loadProjectDetail(proj.id);
  },

  async onSaveItem() {
    const proj = this.data.activeProject;
    if (!proj) return;
    const title = this.data.itemFormTitle.trim();
    const note = this.data.itemFormNote.trim();
    const status = this.data.itemFormStatus;
    if (!title) {
      wx.showToast({ title: "请输入事项标题", icon: "none" });
      return;
    }
    const prev = this.data.editingItem;
    if (prev) {
      const base: Record<string, unknown> = {};
      const changes: Record<string, unknown> = {};
      if (prev.title !== title) {
        base.title = prev.title;
        changes.title = title;
      }
      if ((prev.note || "") !== note) {
        base.note = prev.note || "";
        changes.note = note;
      }
      if (prev.status !== status) {
        base.status = prev.status;
        changes.status = status;
      }
      if (Object.keys(changes).length > 0) {
        const nextItems = this.data.allItems.map((i) =>
          i.id === prev.id ? { ...i, title, note, status } : i,
        );
        this.setData({
          allItems: nextItems,
          filteredItems: toDisplayItems(nextItems, this.data.statusFilter),
        });
        await queueAndSync({
          entity: "projectItem",
          action: "update",
          id: prev.id,
          projectId: proj.id,
          base,
          changes,
          label: title,
        });
      }
    } else {
      const id = generateClientId("pitem");
      const created: ProjectItem = {
        id,
        projectId: proj.id,
        title,
        note,
        status,
      };
      const nextItems = [created, ...this.data.allItems];
      this.setData({
        allItems: nextItems,
        filteredItems: toDisplayItems(nextItems, this.data.statusFilter),
      });
      await queueAndSync({
        entity: "projectItem",
        action: "create",
        id,
        projectId: proj.id,
        changes: { projectId: proj.id, title, note, status },
        label: title,
      });
    }
    this.setData({ showItemEditor: false });
    void this.loadProjectDetail(proj.id);
  },

  async onDeleteItem() {
    const proj = this.data.activeProject;
    const prev = this.data.editingItem;
    if (!proj || !prev) return;
    const nextItems = this.data.allItems.filter((i) => i.id !== prev.id);
    this.setData({
      allItems: nextItems,
      filteredItems: toDisplayItems(nextItems, this.data.statusFilter),
      showItemEditor: false,
    });
    await queueAndSync({
      entity: "projectItem",
      action: "delete",
      id: prev.id,
      projectId: proj.id,
      label: prev.title,
    });
    void this.loadProjectDetail(proj.id);
  },
});
