(() => {
  const MOCK = window.DIANGUANJIA_MOCK;

  // Unified Lucide-style linear rounded SVG icons (stroke-width 1.8, 24x24)
  const ICONS = {
    store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M9 20v-6h6v6"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    checkSquare: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    minimize: '<path d="M5 12h14"/>',
    external: '<path d="M14 4h6v6"/><path d="M10 14L20 4"/><path d="M19 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h6"/>',
    x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    alert: '<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    wifiOff: '<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M5 12.8a10 10 0 0 1 5.2-2.7"/><path d="M16.7 11a10 10 0 0 1 2.3 1.8"/><path d="M12 20h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    chevronUp: '<path d="M18 15l-6-6-6 6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11 4.93"/><path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07L13 19.07"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  };
  const ic = (name, cls = "") =>
    `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const clone = (v) => JSON.parse(JSON.stringify(v));

  let state = createInitialState();
  let toastTimer = null;
  let previewTimer = null;

  function createInitialState() {
    return {
      theme: "dark",
      islandMode: "expanded", // "collapsed" | "preview" | "expanded"
      activePage: "dianguanjia", // "todo" | "music" | "dianguanjia" | "messages"
      dgjTab: "overview", // "overview" | "alerts"
      msgSource: "qq", // "qq" | "wechat" | "mail" (不含店管家)
      msgFilter: "all", // "all" | "important"
      viewState: "normal", // "normal" | "stale" | "empty" | "loading" | "error" | "signedOut" | "long"
      settingsTab: "dianguanjia", // "dianguanjia" | "sync" | "layout"
      showCollapsedSlot: true,
      notifyFilter: "all", // "all" | "important"
      contractOpen: true,
      inspectorOpen: true,
      snapshot: clone(MOCK.normalSnapshot),
      events: clone(MOCK.initialEvents),
      previewEvent: null,
      modal: null,
      toast: null,
      pushCounter: 10,
      lastEventIdFlash: null,
    };
  }

  function showToast(text) {
    state.toast = text;
    renderToast();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      state.toast = null;
      renderToast();
    }, 2600);
  }

  function formatRel(ts) {
    const diff = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (diff < 60) return `${diff} 秒前`;
    if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
    return `${Math.floor(diff / 3600)} 小时前`;
  }

  function getActiveSnapshot() {
    if (state.viewState === "long") return MOCK.longTextSnapshot;
    return state.snapshot;
  }

  function getUnreadCount() {
    return state.events.filter((e) => !e.resolved && !e.read).length;
  }

  function getVisibleEvents() {
    return state.events
      .filter((e) => !e.resolved)
      .filter((e) => (state.msgFilter === "important" ? e.level !== "info" : true))
      .sort((a, b) => b.occurredAt - a.occurredAt);
  }

  function getSafeUrl(raw) {
    if (!raw || typeof raw !== "string") return null;
    try {
      const u = new URL(raw);
      return u.protocol === "https:" ? u.toString() : null;
    } catch {
      return null;
    }
  }

  /* ---------- Island Renderers ---------- */
  function renderIsland() {
    const root = document.getElementById("island-root");
    const hint = document.getElementById("stage-hint");
    root.className = `island-notch is-${state.islandMode}`;

    if (state.islandMode === "collapsed") {
      root.innerHTML = renderCollapsed();
      hint.innerHTML = `${ic("store", "icon-sm")} 折叠态 · 点击小岛展开（“店管家”短摘要位受「外观 → 岛上的排列」控制）`;
      return;
    }
    if (state.islandMode === "preview") {
      root.innerHTML = renderPreview();
      hint.innerHTML = `${ic("bell", "icon-sm")} 预览弹条态 · 点击卡片直达「店管家 → 提醒」，点外链图标仅做安全预览`;
      return;
    }
    root.innerHTML = renderExpanded();
    const subLabel = state.activePage === "dianguanjia" ? ` · ${state.dgjTab === "overview" ? "概览" : "提醒"}` : "";
    hint.innerHTML = `${ic("store", "icon-sm")} 展开态 · 当前页签：<strong>${pageName(state.activePage)}${subLabel}</strong> · 视图态：<strong>${viewStateLabel(state.viewState)}</strong>`;
  }

  function pageName(p) {
    return { todo: "待办", music: "音乐", dianguanjia: "店管家", messages: "消息" }[p] || p;
  }
  function viewStateLabel(v) {
    return {
      normal: "正常态",
      stale: "已过期（TTL 超时）",
      empty: "空态",
      loading: "加载态",
      error: "SSE 断连错误",
      signedOut: "未登录统一邮箱",
      long: "长文案压测",
    }[v];
  }

  function renderCollapsed() {
    const snap = getActiveSnapshot();
    const isStale = state.viewState === "stale";
    const isOffline = state.viewState === "error" || state.viewState === "signedOut";
    const pulseCls = isOffline ? "is-offline" : snap.tone === "danger" ? "is-danger" : snap.tone === "warning" ? "is-warning" : "";
    const showSlot = state.showCollapsedSlot && state.viewState !== "empty" && state.viewState !== "signedOut" && !!snap.collapsedText;
    const slotCls = isStale ? "is-stale" : snap.tone === "danger" ? "is-danger" : snap.tone === "normal" ? "is-normal" : "";
    const slotText = state.viewState === "error" ? "连接断开" : isStale ? `${snap.collapsedText} · 过期` : snap.collapsedText;

    return `
      <div class="collapsed-bar" role="button" tabindex="0" data-action="expand-island" title="点击展开灵动岛">
        <span class="pulse-dot ${pulseCls}"></span>
        <span class="collapsed-title">整理店管家推送契约</span>
        ${showSlot ? `<span class="collapsed-sep"></span><span class="collapsed-slot ${slotCls}">${ic("store", "icon-sm")}<span>${esc(slotText)}</span></span>` : ""}
        <span class="collapsed-meta">10:34</span>
      </div>
    `;
  }

  function renderPreview() {
    const ev = state.previewEvent || state.events.find((e) => !e.resolved) || MOCK.initialEvents[0];
    const barCls = ev.level === "critical" ? "is-critical" : ev.level === "warning" ? "is-warning" : "";
    const safeUrl = getSafeUrl(ev.url);
    return `
      <div class="preview-banner" data-action="preview-open-messages">
        <span class="preview-accent-bar ${barCls}"></span>
        <div class="preview-body">
          <div class="preview-top">
            ${ic("store", "icon-sm")}
            <span class="preview-source">店管家 · ${esc(ev.category)}</span>
            <span class="preview-time">${formatRel(ev.occurredAt)}</span>
          </div>
          <div class="preview-title">${esc(ev.title)}</div>
          <div class="preview-text">${esc(ev.body)}</div>
        </div>
        <div class="preview-actions">
          ${safeUrl ? `<button class="icon-btn" data-action="open-link" data-url="${esc(safeUrl)}" data-title="${esc(ev.title)}" title="打开安全外链">${ic("external", "icon-sm")}</button>` : ""}
          <button class="icon-btn" data-action="dismiss-preview" title="收起预览">${ic("x", "icon-sm")}</button>
        </div>
      </div>
    `;
  }

  function renderExpanded() {
    const unread = getUnreadCount();
    return `
      <div class="island-header">
        <div class="page-dots" role="tablist">
          <button class="page-pill ${state.activePage === "todo" ? "is-active" : ""}" data-action="set-page" data-page="todo">${ic("checkSquare", "icon-sm")}待办</button>
          <button class="page-pill ${state.activePage === "music" ? "is-active" : ""}" data-action="set-page" data-page="music">${ic("music", "icon-sm")}音乐</button>
          <button class="page-pill ${state.activePage === "dianguanjia" ? "is-active" : ""}" data-action="set-page" data-page="dianguanjia">
            ${ic("store", "icon-sm")}店管家${unread > 0 && state.viewState !== "signedOut" ? `<span class="badge-count">${unread}</span>` : ""}
          </button>
          <button class="page-pill ${state.activePage === "messages" ? "is-active" : ""}" data-action="set-page" data-page="messages">${ic("bell", "icon-sm")}消息</button>
        </div>
        <div class="header-tools">
          <button class="icon-btn" data-action="focus-settings" title="打开店管家设置">${ic("settings", "icon-sm")}</button>
          <button class="icon-btn" data-action="collapse-island" title="收起灵动岛">${ic("minimize", "icon-sm")}</button>
        </div>
      </div>
      <div class="island-body">
        ${state.activePage === "dianguanjia" ? renderDgjPage() : ""}
        ${state.activePage === "messages" ? renderMessagesPlaceholder() : ""}
        ${state.activePage === "todo" ? `<div class="placeholder-page">${ic("checkSquare", "icon-lg")}<div style="margin-top:8px">现有「待办」页面占位<br/><span style="font-size:11px;color:var(--text-3)">本原型仅演示「店管家」相关页面，点击顶栏切回「店管家」</span></div></div>` : ""}
        ${state.activePage === "music" ? `<div class="placeholder-page">${ic("music", "icon-lg")}<div style="margin-top:8px">现有「音乐」页面占位<br/><span style="font-size:11px;color:var(--text-3)">本原型仅演示「店管家」相关页面</span></div></div>` : ""}
      </div>
    `;
  }

  function renderDgjPage() {
    const unread = getUnreadCount();
    const totalAlerts = state.events.filter((e) => !e.resolved).length;
    return `
      <div class="dgj-subtabs" role="tablist" aria-label="店管家子视图">
        <button class="dgj-subtab ${state.dgjTab === "overview" ? "is-active" : ""}" data-action="set-dgj-tab" data-tab="overview">概览</button>
        <button class="dgj-subtab ${state.dgjTab === "alerts" ? "is-active" : ""}" data-action="set-dgj-tab" data-tab="alerts">
          提醒 (${totalAlerts})${unread > 0 && state.viewState !== "signedOut" ? `<span class="badge-count">${unread}</span>` : ""}
        </button>
      </div>
      ${state.dgjTab === "overview" ? renderDgjOverview() : renderDgjAlerts()}
    `;
  }

  function renderDgjOverview() {
    if (state.viewState === "signedOut") {
      return `
        <div class="state-box">
          <div class="state-icon">${ic("link", "icon-lg")}</div>
          <div class="state-title">尚未登录统一邮箱账号</div>
          <div class="state-desc">「店管家」与「跨设备同步」插件、小程序共用同一个邮箱账号。请先登录账号，即可自动订阅你的店管家通道。</div>
          <button class="btn btn-primary btn-sm" data-action="goto-sync-login" style="margin-top:4px">前往登录账号</button>
        </div>
      `;
    }
    if (state.viewState === "loading") {
      return `
        <div class="panel-top">
          <div class="panel-title-wrap">
            <div class="panel-headline">正在连接店管家通道…</div>
            <div class="panel-subtitle">正在通过 SSE 拉取最新快照（仅同步当前态，不补弹历史提醒）</div>
          </div>
          <span class="status-chip is-muted">连接中</span>
        </div>
        <div class="skeleton-grid"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>
        <div class="skeleton skeleton-row"></div>
        <div class="skeleton skeleton-row"></div>
      `;
    }
    if (state.viewState === "error") {
      return `
        <div class="state-box">
          <div class="state-icon is-danger">${ic("wifiOff", "icon-lg")}</div>
          <div class="state-title">与推送服务连接已断开</div>
          <div class="state-desc">无法连接 <span class="mono">https://fbkjsj.cn/ngy-sync</span>（网络抖动或服务端重启）。系统正在退避重连，重连后自动按游标补拉。</div>
          <div style="display:flex;gap:8px;margin-top:4px">
            <button class="btn btn-primary btn-sm" data-action="retry-connect">${ic("refresh", "icon-sm")}立即重连</button>
            <button class="btn btn-sm" data-action="focus-settings">查看连接状态</button>
          </div>
        </div>
      `;
    }
    if (state.viewState === "empty") {
      return `
        <div class="state-box">
          <div class="state-icon">${ic("inbox", "icon-lg")}</div>
          <div class="state-title">暂时没有店管家数据</div>
          <div class="state-desc">SSE 通道已就绪（<span class="mono">${esc(MOCK.account.email)}</span>），等待店管家后端向内网接口推送首条状态快照。</div>
          <button class="btn btn-sm" data-action="sim-push-snapshot" style="margin-top:4px">模拟店管家推入快照</button>
        </div>
      `;
    }

    const snap = getActiveSnapshot();
    const isStale = state.viewState === "stale";
    const chipCls = isStale ? "is-muted" : snap.tone === "danger" ? "is-danger" : snap.tone === "warning" ? "is-warning" : "";
    const chipText = isStale ? "数据已过期" : "SSE 实时";

    return `
      <div class="panel-top">
        <div class="panel-title-wrap">
          <div class="panel-headline">${esc(snap.headline)}</div>
          ${snap.subtitle ? `<div class="panel-subtitle">${esc(snap.subtitle)}</div>` : ""}
        </div>
        <span class="status-chip ${chipCls}">${isStale ? ic("clock", "icon-sm") : `<span class="pulse-dot ${snap.tone === "danger" ? "is-danger" : snap.tone === "warning" ? "is-warning" : ""}"></span>`}${chipText}</span>
      </div>

      ${isStale ? `<div style="margin-bottom:10px;padding:7px 10px;border-radius:8px;background:var(--color-warning-soft);color:var(--color-warning);font-size:11px;display:flex;align-items:center;gap:6px">${ic("alert", "icon-sm")}<span>已超过 ${snap.ttlSeconds}s 未收到新快照，以下数值可能滞后，请检查店管家推送任务。</span></div>` : ""}

      <div class="metrics-grid">
        ${snap.metrics.slice(0, 6).map((m) => `
          <div class="metric-card ${isStale ? "is-stale" : ""}">
            <div class="metric-label" title="${esc(m.label)}">${esc(m.label)}</div>
            <div class="metric-value is-${m.tone || "normal"}" title="${esc(m.value)}">${esc(m.value)}</div>
            ${m.delta ? `<div class="metric-delta is-${m.tone || "normal"}" title="${esc(m.delta)}">${esc(m.delta)}</div>` : ""}
          </div>
        `).join("")}
      </div>

      <div class="section-label">
        <span>状态明细（${snap.rows.length} / 20）</span>
        <span>全量替换 · 只读展示</span>
      </div>
      <div class="row-list">
        ${snap.rows.slice(0, 20).map((r) => {
          const safeUrl = getSafeUrl(r.url);
          return `
            <button class="status-row ${safeUrl ? "is-clickable" : ""} ${isStale ? "is-stale" : ""}" ${safeUrl ? `data-action="open-link" data-url="${esc(safeUrl)}" data-title="${esc(r.title)}"` : "disabled"}>
              <span class="row-tone is-${r.tone || "normal"}"></span>
              <div class="row-main">
                <div class="row-title-line">
                  <span class="row-title" title="${esc(r.title)}">${esc(r.title)}</span>
                  ${r.badge ? `<span class="row-badge is-${r.tone || "normal"}">${esc(r.badge)}</span>` : ""}
                </div>
                ${r.detail ? `<div class="row-detail" title="${esc(r.detail)}">${esc(r.detail)}</div>` : ""}
              </div>
              <div class="row-right">
                ${r.value ? `<span class="row-value">${esc(r.value)}</span>` : ""}
                ${safeUrl ? ic("external", "icon-sm") : ""}
              </div>
            </button>
          `;
        }).join("")}
      </div>

      <div class="island-footer">
        <span>通道：${esc(MOCK.account.email)}</span>
        <span>更新于 ${isStale ? "12 分钟前" : formatRel(snap.updatedAt)}</span>
      </div>
    `;
  }

  function renderMessagesPlaceholder() {
    return `
      <div class="msg-source-tabs">
        <button class="source-tab ${state.msgSource === "qq" ? "is-active" : "is-muted"}" data-action="set-msg-source" data-source="qq">QQ</button>
        <button class="source-tab ${state.msgSource === "wechat" ? "is-active" : "is-muted"}" data-action="set-msg-source" data-source="wechat">微信</button>
        <button class="source-tab ${state.msgSource === "mail" ? "is-active" : "is-muted"}" data-action="set-msg-source" data-source="mail">邮箱</button>
      </div>
      <div class="placeholder-page">
        ${ic("bell", "icon-lg")}
        <div style="margin-top:8px">「消息」页仅保留原有 QQ / 微信 / 邮箱来源<br/><span style="font-size:11px;color:var(--text-3)">店管家的提醒与概览均独立收在顶栏「店管家」页签内</span></div>
      </div>
    `;
  }

  function renderDgjAlerts() {
    const unread = getUnreadCount();
    const list = getVisibleEvents();

    return `
      <div class="msg-toolbar">
        <div class="seg-mini">
          <button class="${state.msgFilter === "all" ? "is-active" : ""}" data-action="set-msg-filter" data-filter="all">全部 (${state.events.filter((e) => !e.resolved).length})</button>
          <button class="${state.msgFilter === "important" ? "is-active" : ""}" data-action="set-msg-filter" data-filter="important">仅重要</button>
        </div>
        <button class="ghost-link" data-action="mark-all-read" ${unread === 0 ? "disabled" : ""}>全部标已读（仅本机）</button>
      </div>

      ${state.viewState === "signedOut" ? `
        <div class="state-box">
          <div class="state-icon">${ic("link", "icon-lg")}</div>
          <div class="state-title">未登录统一邮箱</div>
          <div class="state-desc">登录后自动同步店管家提醒事件（冷启动仅入列，不补弹历史预览）。</div>
        </div>
      ` : list.length === 0 || state.viewState === "empty" ? `
        <div class="state-box">
          <div class="state-icon">${ic("inbox", "icon-lg")}</div>
          <div class="state-title">暂无未解决的店管家提醒</div>
          <div class="state-desc">下游推送新事件或撤回已解决告警后，会实时同步到这里。</div>
        </div>
      ` : `
        <div class="row-list">
          ${list.map((ev) => {
            const safeUrl = getSafeUrl(ev.url);
            const flash = state.lastEventIdFlash === ev.eventId ? "is-new" : "";
            return `
              <div class="event-card ${ev.read ? "is-read" : "is-unread"} ${flash}">
                <span class="event-level-bar is-${ev.level}"></span>
                <div class="event-main">
                  <div class="event-head">
                    <span class="event-cat">${esc(ev.category)}</span>
                    <span style="font-size:10px;color:var(--text-3)">${ev.level === "critical" ? "紧急" : ev.level === "warning" ? "重要" : "普通"}</span>
                    <span class="event-time">${formatRel(ev.occurredAt)}</span>
                  </div>
                  <div class="event-title">${esc(ev.title)}</div>
                  <div class="event-body">${esc(ev.body)}</div>
                  <div class="event-foot">
                    ${safeUrl ? `<button class="pill-btn is-primary" data-action="open-link" data-url="${esc(safeUrl)}" data-title="${esc(ev.title)}">${ic("external", "icon-sm")}查看详情</button>` : ""}
                    ${!ev.read ? `<button class="pill-btn" data-action="mark-read" data-id="${esc(ev.eventId)}">${ic("check", "icon-sm")}已读（仅本机）</button>` : `<span style="font-size:10px;color:var(--text-3)">已读 · 不回传店管家</span>`}
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `}
    `;
  }

  /* ---------- Settings Window Renderer ---------- */
  function renderSettings() {
    const root = document.getElementById("settings-root");
    root.innerHTML = `
      <aside class="settings-sidebar">
        <div class="sidebar-brand">${ic("store", "icon-sm")}ngy-island 设置</div>
        <div class="sidebar-group">外观</div>
        <button class="sidebar-item ${state.settingsTab === "layout" ? "is-active" : ""}" data-action="set-settings-tab" data-tab="layout">岛上的排列</button>
        <div class="sidebar-group">功能</div>
        <button class="sidebar-item ${state.settingsTab === "sync" ? "is-active" : ""}" data-action="set-settings-tab" data-tab="sync">跨设备同步</button>
        <button class="sidebar-item ${state.settingsTab === "dianguanjia" ? "is-active" : ""}" data-action="set-settings-tab" data-tab="dianguanjia">
          店管家<span class="sidebar-dot"></span>
        </button>
      </aside>
      <main class="settings-content">
        ${state.settingsTab === "dianguanjia" ? renderDgjSettings() : ""}
        ${state.settingsTab === "sync" ? renderSyncSettings() : ""}
        ${state.settingsTab === "layout" ? renderLayoutSettings() : ""}
      </main>
    `;
  }

  function renderDgjSettings() {
    const signedOut = state.viewState === "signedOut";
    const statusText = signedOut ? "未登录" : state.viewState === "error" ? "连接中断，重连中" : "SSE 实时已连接";
    const statusCls = signedOut || state.viewState === "error" ? "is-danger" : "";

    return `
      <div class="settings-head">
        <div>
          <div class="settings-title">店管家</div>
          <div class="settings-sub">内置原生插件 · 上游定义推送规则，接收店管家后端上报的提醒与状态快照</div>
        </div>
        <span class="status-chip ${statusCls}">${statusText}</span>
      </div>

      <div class="settings-card">
        <div class="settings-card-title">账号与通道（与跨设备同步、小程序共用同一邮箱）</div>
        <div class="setting-row">
          <div>
            <div class="setting-label">${signedOut ? "未绑定登录邮箱" : esc(MOCK.account.email)}</div>
            <div class="setting-desc">${signedOut ? "登录统一邮箱账号后自动订阅你的店管家通道，无需开启待办同步功能。" : `通道 ID：${esc(MOCK.account.channelId)} · 订阅端：${esc(MOCK.account.serverUrl)}`}</div>
          </div>
          ${signedOut
            ? `<button class="btn btn-primary btn-sm" data-action="mock-sign-in">模拟登录</button>`
            : `<button class="btn btn-sm" data-action="set-view-state" data-state="signedOut">模拟退出</button>`}
        </div>
      </div>

      <div class="settings-card">
        <div class="settings-card-title">展示与提醒</div>
        <div class="setting-row">
          <div>
            <div class="setting-label">在折叠岛显示短摘要位</div>
            <div class="setting-desc">读取快照里的 <span class="mono">collapsedText</span>；为空或未推送时自动隐身，可在「外观 → 岛上的排列」拖动或隐藏。</div>
          </div>
          <button class="switch ${state.showCollapsedSlot ? "is-on" : ""}" role="switch" aria-checked="${state.showCollapsedSlot}" data-action="toggle-slot"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">折叠岛弹预览的级别</div>
            <div class="setting-desc">首次启动/重连补拉的历史事件永不补弹，仅对连接期间新到达的事件生效。</div>
          </div>
          <div class="seg-control">
            <button class="${state.notifyFilter === "all" ? "is-active" : ""}" data-action="set-notify-filter" data-val="all">全部级别</button>
            <button class="${state.notifyFilter === "important" ? "is-active" : ""}" data-action="set-notify-filter" data-val="important">仅重要 / 紧急</button>
          </div>
        </div>
      </div>

      <div class="settings-card">
        <div class="settings-card-title">
          <span>下游对接契约（只读参考）</span>
          <div style="display:flex;gap:6px">
            <button class="ghost-link" data-action="copy-contract">${ic("copy", "icon-sm")}复制示例</button>
            <button class="ghost-link" data-action="toggle-contract">${state.contractOpen ? "收起" : "展开"}</button>
          </div>
        </div>
        <div class="setting-desc">店管家与 <span class="mono">sync-server</span> 同机部署，直接走内网 HTTP（Nginx 已拦截公网）；你的桌面电脑走公网 HTTPS 订阅。</div>
        ${state.contractOpen ? `<pre class="code-box">${esc(MOCK.contractSample)}</pre>` : ""}
      </div>
    `;
  }

  function renderSyncSettings() {
    const signedOut = state.viewState === "signedOut";
    return `
      <div class="settings-head">
        <div>
          <div class="settings-title">跨设备同步</div>
          <div class="settings-sub">此页仅示意「统一邮箱账号」复用关系，登录态独立于同步开关</div>
        </div>
      </div>
      <div class="settings-card">
        <div class="setting-row">
          <div>
            <div class="setting-label">${signedOut ? "当前未登录" : `已登录：${esc(MOCK.account.email)}`}</div>
            <div class="setting-desc">店管家、灵动岛、小程序始终使用同一个邮箱账号进行通道匹配。</div>
          </div>
          <button class="btn ${signedOut ? "btn-primary" : ""} btn-sm" data-action="${signedOut ? "mock-sign-in" : "set-settings-tab"}" data-tab="dianguanjia">${signedOut ? "模拟登录并返回" : "返回店管家"}</button>
        </div>
      </div>
    `;
  }

  function renderLayoutSettings() {
    return `
      <div class="settings-head">
        <div>
          <div class="settings-title">岛上的排列</div>
          <div class="settings-sub">示意新增的「店管家」折叠岛常驻位（点击切换显隐，实时同步上方折叠岛）</div>
        </div>
      </div>
      <div class="settings-card">
        <div class="settings-card-title">显示在折叠岛上</div>
        <div class="layout-preview-strip">
          <span class="layout-chip">状态灯</span>
          <span class="layout-chip">文字</span>
          <span class="layout-chip">音乐</span>
          ${state.showCollapsedSlot ? `<button class="layout-chip is-dgj" data-action="toggle-slot" title="点击移入隐藏盒">${ic("store", "icon-sm")}店管家 ×</button>` : ""}
          <span class="layout-chip">时钟</span>
        </div>
      </div>
      <div class="settings-card">
        <div class="settings-card-title">已隐藏（不占折叠岛宽度）</div>
        <div class="layout-preview-strip">
          ${!state.showCollapsedSlot ? `<button class="layout-chip is-dgj is-hidden" data-action="toggle-slot" title="点击恢复显示">${ic("store", "icon-sm")}店管家 +</button>` : `<span style="font-size:12px;color:var(--text-3)">点击上方「店管家」可移入此处</span>`}
        </div>
        <div style="margin-top:12px"><button class="btn btn-sm" data-action="preview-collapsed">在上方查看折叠岛效果</button></div>
      </div>
    `;
  }

  /* ---------- Modal / Toast / Inspector ---------- */
  function renderModal() {
    const root = document.getElementById("modal-root");
    if (!state.modal) { root.innerHTML = ""; return; }
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="打开安全外链">
          <div class="modal-title">
            <span>打开安全外链（只读跳转）</span>
            <button class="icon-btn" data-action="close-modal">${ic("x", "icon-sm")}</button>
          </div>
          <div class="modal-body">
            <div>来源条目的目标：<strong>${esc(state.modal.title)}</strong></div>
            <div style="margin-top:6px">宿主仅放行 <span class="mono">https://</span> 外链，由系统默认浏览器打开；原型阶段仅做确认预览，不实际跳转。</div>
            <div class="modal-url">${esc(state.modal.url)}</div>
          </div>
          <div class="modal-actions">
            <button class="btn btn-sm" data-action="close-modal">取消</button>
            <button class="btn btn-primary btn-sm" data-action="confirm-open-link">${ic("external", "icon-sm")}模拟用浏览器打开</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderToast() {
    const root = document.getElementById("toast-root");
    root.innerHTML = state.toast ? `<div class="toast">${ic("check", "icon-sm")}<span>${esc(state.toast)}</span></div>` : "";
  }

  function renderInspector() {
    const root = document.getElementById("inspector-root");
    const states = [
      ["normal", "正常"],
      ["stale", "已过期"],
      ["empty", "空态"],
      ["loading", "加载"],
      ["error", "断连"],
      ["signedOut", "未登录"],
      ["long", "长文案"],
    ];
    root.innerHTML = `
      <div class="inspector ${state.inspectorOpen ? "" : "is-collapsed"}">
        <div class="inspector-head" data-action="toggle-inspector">
          <span style="display:inline-flex;align-items:center;gap:6px">原型检查条 <span class="inspector-tag">仅演示用</span></span>
          ${ic(state.inspectorOpen ? "chevronDown" : "chevronUp", "icon-sm")}
        </div>
        ${state.inspectorOpen ? `
          <div class="inspector-body">
            <div>
              <div class="insp-group-label">岛屿形态 & 配色</div>
              <div class="insp-pills">
                <button class="insp-btn ${state.islandMode === "collapsed" ? "is-active" : ""}" data-action="set-mode" data-mode="collapsed">折叠态</button>
                <button class="insp-btn ${state.islandMode === "preview" ? "is-active" : ""}" data-action="set-mode" data-mode="preview">预览条</button>
                <button class="insp-btn ${state.islandMode === "expanded" ? "is-active" : ""}" data-action="set-mode" data-mode="expanded">展开态</button>
                <button class="insp-btn" data-action="toggle-theme">${state.theme === "dark" ? "切浅色" : "切深色"}</button>
              </div>
            </div>
            <div>
              <div class="insp-group-label">界面状态压测</div>
              <div class="insp-pills">
                ${states.map(([k, label]) => `<button class="insp-btn ${state.viewState === k ? "is-active" : ""}" data-action="set-view-state" data-state="${k}">${label}</button>`).join("")}
              </div>
            </div>
            <div>
              <div class="insp-group-label">模拟下游推送</div>
              <div class="insp-pills">
                <button class="insp-btn" data-action="sim-push-event">推新提醒</button>
                <button class="insp-btn" data-action="sim-push-info">推 info</button>
                <button class="insp-btn" data-action="sim-push-snapshot">更新快照</button>
                <button class="insp-btn" data-action="sim-resolve-one">撤销告警</button>
                <button class="insp-btn" data-action="reset-demo">重置数据</button>
              </div>
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderAll() {
    document.documentElement.setAttribute("data-theme", state.theme);
    renderIsland();
    renderSettings();
    renderModal();
    renderInspector();
  }

  /* ---------- Actions ---------- */
  function pushSimulatedEvent(level) {
    state.pushCounter += 1;
    const id = `evt_20261222_0${state.pushCounter}`;
    const isInfo = level === "info";
    const ev = isInfo
      ? {
          eventId: id,
          groupKey: `report:${id}`,
          level: "info",
          category: "report",
          title: "午高峰出餐汇总（info）",
          body: "近 1 小时出餐 74 单，平均出餐时长 8.2 分钟。",
          occurredAt: Date.now(),
          url: "https://fbkjsj.cn:18083/reports/realtime",
          read: false,
          resolved: false,
        }
      : {
          eventId: id,
          groupKey: `order:${id}`,
          level: "critical",
          category: "order",
          title: "新催单告警：麻辣烫（科技园店）",
          body: "订单 #8841 已超时 6 分钟未骑手取餐，请及时联系。",
          occurredAt: Date.now(),
          url: "https://fbkjsj.cn:18083/merchant/orders?shop=8841",
          read: false,
          resolved: false,
        };
    state.events.unshift(ev);
    state.lastEventIdFlash = id;
    if (state.viewState === "empty" || state.viewState === "signedOut") state.viewState = "normal";

    const filteredOut = state.notifyFilter === "important" && isInfo;
    if (filteredOut) {
      showToast("已入「店管家 → 提醒」列表（当前仅弹重要/紧急，未弹预览）");
    } else {
      state.previewEvent = ev;
      state.islandMode = "preview";
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => {
        if (state.islandMode === "preview") {
          state.islandMode = "expanded";
          state.activePage = "dianguanjia";
          state.dgjTab = "alerts";
          renderAll();
        }
      }, 6500);
      showToast(`模拟收到下游事件 ${id}`);
    }
    renderAll();
  }

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    const action = el.dataset.action;

    if (action === "open-link") {
      e.stopPropagation();
      const safe = getSafeUrl(el.dataset.url);
      if (safe) { state.modal = { url: safe, title: el.dataset.title || "外链" }; renderModal(); }
      return;
    }
    if (action === "close-modal" || (action === "close-modal-backdrop" && e.target === el)) {
      state.modal = null; renderModal(); return;
    }
    if (action === "confirm-open-link") {
      const url = state.modal?.url;
      state.modal = null; renderModal();
      showToast(`已模拟浏览器打开：${url}`);
      return;
    }
    if (action === "expand-island") { state.islandMode = "expanded"; renderAll(); return; }
    if (action === "collapse-island") { state.islandMode = "collapsed"; renderAll(); return; }
    if (action === "dismiss-preview") { e.stopPropagation(); clearTimeout(previewTimer); state.islandMode = "collapsed"; renderAll(); return; }
    if (action === "preview-open-messages") {
      clearTimeout(previewTimer);
      state.islandMode = "expanded"; state.activePage = "dianguanjia"; state.dgjTab = "alerts";
      renderAll(); return;
    }
    if (action === "set-page") { state.activePage = el.dataset.page; renderAll(); return; }
    if (action === "set-dgj-tab") { state.dgjTab = el.dataset.tab; renderIsland(); return; }
    if (action === "set-msg-source") { state.msgSource = el.dataset.source; renderIsland(); return; }
    if (action === "set-msg-filter") { state.msgFilter = el.dataset.filter; renderIsland(); return; }
    if (action === "mark-read") {
      const target = state.events.find((x) => x.eventId === el.dataset.id);
      if (target) target.read = true;
      showToast("已在本地标为已读（不回传店管家）");
      renderAll(); return;
    }
    if (action === "mark-all-read") {
      state.events.forEach((x) => { x.read = true; });
      showToast("已将当前列表全部标为已读（仅本机）");
      renderAll(); return;
    }
    if (action === "focus-settings") {
      state.settingsTab = "dianguanjia"; renderSettings();
      document.getElementById("settings-root").scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    if (action === "goto-sync-login") {
      state.settingsTab = "sync"; renderSettings();
      document.getElementById("settings-root").scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    if (action === "mock-sign-in") {
      state.viewState = "normal"; state.settingsTab = "dianguanjia";
      showToast(`已登录 ${MOCK.account.email}（冷启动历史不补弹）`);
      renderAll(); return;
    }
    if (action === "set-settings-tab") { state.settingsTab = el.dataset.tab; renderSettings(); return; }
    if (action === "toggle-slot") {
      state.showCollapsedSlot = !state.showCollapsedSlot;
      showToast(state.showCollapsedSlot ? "已在折叠岛恢复「店管家」短摘要位" : "已将「店管家」短摘要位拖入隐藏盒");
      renderAll(); return;
    }
    if (action === "preview-collapsed") { state.islandMode = "collapsed"; renderAll(); return; }
    if (action === "set-notify-filter") {
      state.notifyFilter = el.dataset.val;
      showToast(state.notifyFilter === "all" ? "折叠岛将弹出全部级别新提醒" : "折叠岛已过滤 info，仅弹重要/紧急");
      renderSettings(); return;
    }
    if (action === "toggle-contract") { state.contractOpen = !state.contractOpen; renderSettings(); return; }
    if (action === "copy-contract") {
      navigator.clipboard?.writeText(MOCK.contractSample).catch(() => {});
      showToast("已复制上下游推送契约示例");
      return;
    }
    if (action === "retry-connect") {
      state.viewState = "loading"; renderAll();
      setTimeout(() => { state.viewState = "normal"; showToast("SSE 重连成功，已按游标补拉快照"); renderAll(); }, 900);
      return;
    }
    if (action === "toggle-inspector") { state.inspectorOpen = !state.inspectorOpen; renderInspector(); return; }
    if (action === "set-mode") { state.islandMode = el.dataset.mode; renderAll(); return; }
    if (action === "toggle-theme") { state.theme = state.theme === "dark" ? "light" : "dark"; renderAll(); return; }
    if (action === "set-view-state") {
      state.viewState = el.dataset.state;
      if (state.viewState === "normal" || state.viewState === "stale" || state.viewState === "long" || state.viewState === "empty" || state.viewState === "error" || state.viewState === "signedOut") {
        if (state.islandMode === "preview") state.islandMode = "expanded";
      }
      renderAll(); return;
    }
    if (action === "sim-push-event") { pushSimulatedEvent("critical"); return; }
    if (action === "sim-push-info") { pushSimulatedEvent("info"); return; }
    if (action === "sim-push-snapshot") {
      state.snapshot = clone(MOCK.normalSnapshot);
      state.snapshot.collapsedText = "全部正常";
      state.snapshot.headline = "全部 20 家门店运行正常";
      state.snapshot.tone = "normal";
      state.snapshot.updatedAt = Date.now();
      state.snapshot.metrics[2] = { label: "异常店铺", value: "0", delta: "较 1 分钟前清零", tone: "success" };
      state.snapshot.rows = state.snapshot.rows.slice(1).map((r) => ({ ...r, badge: "已恢复", tone: "normal" }));
      state.viewState = "normal";
      showToast("模拟快照全量覆盖：异常清零");
      renderAll(); return;
    }
    if (action === "sim-resolve-one") {
      const target = state.events.find((e) => !e.resolved);
      if (!target) { showToast("当前没有可撤销的告警"); return; }
      target.resolved = true;
      showToast(`已撤销/解决：${target.title}`);
      renderAll(); return;
    }
    if (action === "reset-demo") {
      clearTimeout(previewTimer);
      state = createInitialState();
      showToast("已恢复初始演示数据");
      renderAll();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.modal) {
      state.modal = null;
      renderModal();
    }
  });

  renderAll();
})();
