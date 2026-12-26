# 架构总览

## ngy-island 双端开发分支

本分支直接基于 Fly Island 3.7.0 的原版主窗口、透明浮岛、托盘和设置窗口。经典插件页沿用 3.3.0 的卡片、顺序和图标。保留 3.7.0 的安装进度和签名校验。下文上游架构中涉及发行、跨产品迁移和命名的内容以本节及 [契约](contracts.md) 为准。

`SettingsPanel` 将原有控制器交给 `BasicPluginCards`，通过 `PluginMarketCard` 统一安装、启停、卸载与设置跳转。待办、音乐、翻译、文件中转、邮箱和 AI 状态使用原有设置字段，剪贴板、QQ、微信和 Windows 通知捕获调用各自的原生控制器。具体功能保留在原功能模块中，基础插件随宿主编译。打包型插件继续使用原版进程和签名协议。未引入第二套 SDK。

Windows 与 macOS 共用同一前端包与 Rust 领域模块，macOS 宿主通过 `get_platform_capabilities` 能力清单门控界面。B/C 档 Windows 独占模块在非 Windows 目标以 `stub.rs` / `*_stub.rs` 桩模块降级并隐藏入口；系统适配集中在 `src-tauri/src/platform/`（非激活面板、刘海与多屏、Carbon 全局热键、剪贴板、文件拖出、字体、全屏与自启）。插件宿主与 SDK 支持 macOS 运行纯跨平台插件。上一版跨平台实验分支 `codex/windows-foundation-fixes` 的删减结构与协议未并入本分支。

本文描述 Fly Island 的运行时架构、目标代码结构、从现有文件到目标位置的迁移映射，以及对外契约清单。编码规则见 [AGENTS.md](../../AGENTS.md)、[src/AGENTS.md](../../src/AGENTS.md) 和 [src-tauri/AGENTS.md](../../src-tauri/AGENTS.md)，历史迁移步骤见 [refactor-plan.md](../archive/architecture/refactor-plan.md)，插件 API v1 架构见 [plugins.md](plugins.md)（进程树清理由 `win32/process_job.rs` 封装）。

### 微信小程序与跨设备同步

[ngy-island Android](../../mobile/README.md) 在 `mobile/` 独立构建。`androidApp` 管理 Compose 页面、Keystore、AlarmManager、系统通知和 WorkManager。`shared` 管理 Room 本地事务、离线操作、冲突、提醒轮次与 Ktor 同步。桌面端各自决定是否响铃，展开待办显示云端保存状态和手机最近确认。设备使用安装实例单独授权。服务端在快照及逐项写入后维护共享计划、跨日来源和设备回执。

`wechat-mini/` 是独立的微信小程序。桌面同步插件通过 `src-tauri/src/system/todo_cloud_sync/` 查看并撤销小程序授权。小程序使用与桌面相同的账号邮箱和密码登录服务端（不需要桌面端生成一次性验证码）。`sync-server/src/mobile/` 向小程序和独立 App 返回账单、待办和项目所需的字段。手机逐项写入，服务端在事务内更新同一份桌面 v2 文档和版本号。桌面仍使用原来的快照接口。接入步骤见[微信小程序一期计划](../wechat-mini-plan.md)。

## 运行时架构

```text
┌──────────────────────── WebView2（同一前端包，按 ?window= 分发）────────────────────────┐
│  main：悬浮岛 · translation：快捷翻译 · clipboard：独立剪贴板 · settings：独立设置     │
│  按需插件窗口：截图/长图编辑、贴图、OCR、护眼休息（录屏复用截图覆盖层）                 │
└────────────┬─────────────────────────────────────────────────────────────────────────┘
             │ invoke（命令，请求/响应）        ▲ emit / emit_to（事件，后端主动推送）
             ▼                                │
┌──────────────────────────────── Rust（Tauri 2）──────────────────────────────────────┐
│  lib.rs 组装：插件 / setup / 托盘 / generate_handler!                                  │
│  领域模块：island · agent_status · system · clipboard_history · file_shelf · media_control │
│           mail · qq_notifications · wechat_reminders · telegram_notifications · translation · settings_window │
│  后台服务：IMAP IDLE 收信、剪贴板监听、通知监听、微信提醒与摘要、鼠标穿透循环          │
└────────────┬─────────────────────────────────────────────────────────────────────────┘
             ▼
   Windows：Win32 / WinRT（SMTC 媒体、音频端点、通知监听、注册表、窗口）、凭据管理器
   macOS：AppKit / Quartz / CoreText（非激活面板、刘海与多屏、Carbon 热键、剪贴板、文件拖出、字体）、Keychain、SMAppService
```

各项数据存在哪里见 [data-storage.md](data-storage.md)。

新用户默认偏好由 `features/onboarding/` 的静态快照与存储初始化负责；`windows/island/initializeDefaults.ts` 在配置恢复后、React 挂载及设置读取前用 Web Lock 协调各窗口，仅主窗口应用原生偏好。`features/appearance/index.ts` 公开 `FIRST_LAUNCH_SETTINGS`；老配置 normalize 继续使用独立的兼容默认值。任何现有应用键均阻止初始化，避免更新改动老用户配置。

外观设置选择本机字体时，`features/appearance/api.ts` 经 `system/fonts.rs` 异步调用 `win32/fonts.rs` 枚举已安装字体。字体名称随外观设置保存，主岛和设置预览复用 `features/appearance/localFont.ts` 生成的字体栈。

[Windows 聊天待办](../todo-agent.md)由 skills/ngy-island 提供 Codex 入口。scripts/todo-bridge 在构建时引入 GoldTodo 的 CLI 任务命令、时间解析、校验与 SQLite 引擎。主窗口的 features/todos/useAgentTodoSync 通过 system/agent_todos 调用同一份本机工具。任务按 ID 绑定到原有列表，按上次同步的各字段合并，保留本地排序。没有额外常驻服务，提醒仍由 useScheduledReminders 处理。

待办每日 Markdown 的可选反向同步由 `features/todos/todoMarkdownSync.ts` 串行协调（稳定采样、三方合并、防回环），`useTodoFileSync.ts` 负责日期/目录生命周期和低频轮询；Rust `system/todo_sync.rs` 提供受限读取及版本比较写入。默认关闭时仍走原 `todo_export.rs` 单向导出。偏好、恢复副本与数据流见 [data-storage.md](data-storage.md)，命令契约见 [contracts.md](contracts.md)。

内置 `sync` 插件由 `features/sync/` 负责账号设置、主窗口独立调度、插件状态和可迁移配置投影、项目、记账与 AI 工具额度记录的合并。手动记录和 Antigravity 自动记录通过 `features/agent-status/index.ts` 复用原有校验和存储，按工具与记录 ID 区分账号。待办关闭时同步仍可运行。同步底层由前端 `features/todo-sync/` 与 Rust `system/todo_cloud_sync/` 负责：纯函数 `snapshot.ts`/`merge.ts` 做按日期文档的三方合并与删除墓碑，`syncEngine.ts` 做单飞拉取、409 重试与恢复日志，`useCloudSync.ts` 在岛窗口调度并把远端结果应用回 `useTodos`（晚于今天的日期先存 `fly-island-todo-sync-future`；`useTodoRollover` 跨天时通过 `startDay` 按 id 合并）。小岛各窗口、同步和店管家共用 `session.rs` 的进程会话。`session_store.rs` 仅在恢复、保存或清理登录时通过 `platform/credentials.rs` 静默访问系统凭据库。保存失败时仍可使用已通过服务端验证的内存会话。HTTPS 客户端使用既有 `reqwest`（rustls）。自建服务端为独立 crate `sync-server/`（axum + SQLite，Docker 部署），API、合并规则、资源占用与安全边界见 [todo-sync.md](../todo-sync.md)，契约见 [contracts.md](contracts.md)，存储键见 [data-storage.md](data-storage.md)。

待办图标位于 `features/todos/icons/`，设置页和收起岛共用渲染组件。自定义 SVG 校验后作为独立图片渲染，收起岛的剩余数量来自当前待办列表。

配置迁移（issue #87）由前端 `features/config-transfer/` 与原生 `config_transfer/` 负责；Win32 JSON 对话框封装在 `win32/file_dialog.rs`。原生模块在服务初始化前恢复允许的数据文件；所有 WebView 在 React 挂载前等待启动门禁，只有主窗口应用 localStorage 后确认完成。插件、剪贴板与 Agent 集成的可迁移部分由各自 `transfer.rs` 提供，凭据不跨边界；异常保留可重试的备份和文件撤销日志。格式见 [contracts.md](contracts.md)。

产品更名兼容由原生 `legacy_migration/` 与前端 `shared/storage/legacyMigration.ts` 负责。原生迁移在 `tauri::Builder` 前迁移应用数据目录、凭据、自启、Hook 配置和回复标记；前端入口同步迁移 WebView localStorage。普通业务模块只使用新名字。

根目录 `release-features.json` 是前端与 Rust 的发布功能开关单一来源：`plugins`、`mailOtp` 当前关闭；`pluginMarket` 自 3.2.8 起在正式版打开（用户要求 2026-11-19）。`pluginMarket` 控制内置市场与正式批准独立包宿主；`plugins` 控制开发模式、本地目录与索引覆盖。正式配置 `plugins:false, pluginMarket:true` 可以运行批准的市场包。关闭市场时原生安装记录保留而不读取；开发宿主与正式宿主的区别见 [插件规范 v2](../plugins/specification.md)。前端通过 `features/releaseFlags.ts` 读取，`src-tauri/build.rs` 将同一配置转为编译期 cfg，由 `release_flags.rs` 导出常量。两项插件能力均关闭时保留旧数据与 IPC 契约，独立宿主不启动进程、请求索引或修改配置；关闭邮箱验证码时邮箱同步不提取验证码或为此请求正文，复制入口也不运行。每项仅改 JSON 中对应的一个值并重新构建即可恢复。回归运行器分别启动正式配置和开启保留功能的 Vite 测试实例；测试覆盖不通过生产运行时开关实现。

Codex 的会话展示仍由 `agent_status/session_scan.rs` 读取 rollout 尾部；`codex_activity.rs` 在内存中增量保存完整文件的 turn 边界、用户提示时间和最后完成时间，避免长上下文把开始记录挤出尾部。按文件修改时间扫描所有日期目录，兼容旧目录中恢复的会话。前端 `features/agent-status/completion.ts` 统一判定显式完成时间变化，供弹出与声音使用。无新增持久化文件。实测与限制见 [Codex 会话排查记录](../archive/investigations/codex-thinking-sessions-2026-11-15.md)。

Agent 的 DSH 桌面端来源由 `agent_status/dsh_sessions.rs`（只读本地检查点、合并去重、宿主聚焦）、dsh_desktop.rs（官方与社区宿主识别、目录发现）、`dsh_credentials.rs`（受限凭据读取）和 `dsh_usage.rs`（官方余额只读查询与内存缓存）承担；从现有会话命令和聚焦命令接入，余额有独立的 `get_dsh_usage` 命令。前端仍在 `features/agent-status/`，余额展示在 `DshQuotaRing.tsx`，纯逻辑在 `dshUsage.ts`。详见 [DSH 接入说明](../deepseek-harness.md)。

WorkBuddy 桌面端会话由 `agent_status/workbuddy_sessions.rs` 只读解析（本地会话记录与打开中的会话登记，聚焦主窗口），从现有会话命令和聚焦命令接入。WorkBuddy 的 `agent_status/workbuddy_connection.rs` 管理专用 WebView2 官网登录和后台续期，`workbuddy_auth.rs` 决定续期时间与失败退避，`workbuddy_cookie_vault.rs` 保存并恢复凭据副本，`workbuddy_usage.rs` 读取积分汇总。远程登录窗口 `workbuddy-sign-in` 使用独立浏览器配置，由本地设置页启动；`workbuddy_profile.rs` 决定它何时需要：5 分钟内的有效读数直接回缓存，读完一次就关掉窗口（独立配置意味着一整套独立的 WebView2 进程，常驻约 250 MB），只有登录进行中时保留。岛屿和设置页共享原生余额缓存，额度环按 `agentQuotaSources` 选择；AI 工具卡统一宿主连接设置，MiniMax 使用新增 `agentShowMinimaxQuota` 选择，包 API 1 不变。

WorkBuddy 官方授权与账单解析在 `workbuddy_official.rs`，登录任务、缓存与凭据轮换由 `workbuddy_official_flow.rs` 协调；`workbuddy_curl.rs` 只用系统 curl 向固定账单域请求，凭据走 stdin。旧网页登录兼容，不要求迁移现有 Cookie。

Z Code 的 Coding Plan 额度由 `agent_status/zcode_usage.rs` 查询，优先读取 Windows 凭据管理器中的手动 API Key 配置（`zcode_api_key.rs`），未配置时回退到 Z Code 桌面版登录凭据；设置页只拿到 Key 是否存在与掩码。额度缓存在原生内存中，Key 或平台变更时清除。

Antigravity 的账号列表由 `features/agent-status/useAntigravityReset.ts` 通过 `agent_status/antigravity_account.rs` 读取。Rust 在查询 Gemini 每周额度前后核对 CLI 当前登录身份。前端等查询完成后再获取跨窗口写锁，按账号更新变动的时间，并复用现有额度同步。

Antigravity 的额度环仍由 `agent_status/antigravity_quota.rs` 向本机语言服务器查询，`antigravity_quota_windows.rs` 解析 `RetrieveUserQuotaSummary` 的真实 5 小时／每周窗口，`antigravity_quota_cache.rs` 在岛屿自己的缓存目录保存成功快照，关闭来源应用或重启岛屿后沿用原始时间与模型窗口。前端 `QuotaRings.tsx` 负责上下弧与独立悬停区域，`AgentProviderMark.tsx` 使用 `assets/brands/marks/` 的无底板品牌标志；会话列表的 `AgentProviderIcon.tsx` 继续使用原始应用磁贴。

微信的进程解析、窗口归属和主窗口选择统一在 `wechat_reminders/source.rs`，供打开动作、提醒监听、摘要读取和探测程序复用；需比较完整路径时使用 `win32/process.rs` 的 canonicalize 与归一化回退。微信摘要开启时，微信提醒服务通过 `win32/caption_close.rs` 将微信关闭按钮的点击转为最小化，通过 `win32/taskbar.rs` 控制最小化窗口的任务栏按钮。

Telegram Desktop 使用 Windows 通知时，`telegram_notifications` 通过 WinRT 读取摘要。用户点击后，服务从当前用户的系统通知数据库只读查询该条通知的激活参数，并交给 Telegram 的原生通知回调。目标失效或激活失败时保留仍可见的卡片，并显示错误。

## 目标结构

前端和 Rust 的目标目录树，以及各目录的职责，分别见 [src/AGENTS.md](../../src/AGENTS.md#目标结构) 和 [src-tauri/AGENTS.md](../../src-tauri/AGENTS.md#目标结构)。本文记录现行模块职责；历史迁移映射已归档。

外观颜色逻辑位于 `features/appearance/`：`HexColorInput` / `hexColor.ts` 处理输入，`colorPalette.ts` 校验三色，`colorRefresh.ts` 编排一次性刷新，`colorPresets.ts` 处理预设去重与上限，`ColorPresetRow` 呈现芯片；所有备份、迁移标记和预设读写仍收口在同目录 `storage.ts`，复用 `lib/storage.ts` 的安全读写。

笔记本电池是插件市场里的内置插件（`features/plugins/native/catalog.ts` 的 `battery`），偏好、快照观察和读数规则位于 `features/battery/`。`windows/island/useIslandBattery.ts` 按安装状态读取，并提供窗口可见性和 Tauri 读取适配器；收起岛为电池位加宽（`slotWidth.ts`）。`BatteryReadout` 画收起态的电池，也用在「岛上的排列」预览里。原生命令在 `system/battery.rs`，通过 `win32/battery.rs` 读取系统电源状态和 WinRT 容量报告。在「设置 → 插件」安装，装上后侧栏多一个「电池」设置栏目（`catalog.ts` 里声明 `settings: { placement: "standalone", category: "battery" }`）。启用曲线时复用系统电源快照，以至少 30 秒的间隔记录电量与充电状态，长时间运行后降低采样密度以保留完整时间跨度。

### 前端依赖方向

```text
main.tsx → windows/ → features/ → components/、lib/、utils/、i18n/、styles/
```

## 其他文档

窗口置顶在插件市场独立安装。主窗口从 `features/window-topmost/` 同步偏好，`window_topmost.rs` 调用 `win32/window_topmost/` 管理当前窗口的置顶和可选边框。快捷键用消息窗口接收，只有存在置顶窗口时才监听系统窗口事件。

截图插件的 `features/screenshot/` 提供标注算法、类型化 IPC、坐标换算、统一 OCR 拼接规则、原位翻译配色与排版、普通截图和长截图共用的有界批量翻译队列及 OCR 自然行模型；`windows/screenshot/` 组合覆盖层（含选区内原位译文层）并提供自适应文字行，`windows/pinned-image/` 组合桌面贴图，`windows/screenshot-ocr/` 提供对标微信的浅色提取文字结果窗口（左侧原图按比例完整显示与行悬停高亮，右侧 280px 可编辑纯文本与单项复制）。Rust 的 `screenshot/` 持有抓屏、OCR、快捷键与窗口生命周期，Windows API 仍位于 `win32/`。翻译通过 `features/translation/index.ts` 复用现有设置；Rust `translation/batch.rs` 校验批量应答的编号或标记，并使用和单条翻译共用的客户端。见 [截图插件](../plugins/screenshot.md)。

截图以 `native/screenshot` 安装状态独立门控，插件卡片打开 `ScreenshotPluginSettings`；`useIslandScreenshot` 将安装开关和快捷键偏好同步到 Rust `screenshot/runtime.rs`，关闭和卸载保留偏好。截图相关窗口前端通过动态导入按需加载；启用后预建并常驻隐藏的截图覆盖层（首次创建使用就绪握手），快捷键线程先用 GDI 冻结屏幕（`screenshot/frame.rs`）再显示覆盖层。OCR 模型空闲后释放，未安装不预建窗口。`screenshot_capabilities` 与 `screenshot_start_task` 提供长截图与录屏的能力版本、统一入口和各自的开关。使用与生命周期见 [截图插件](../plugins/screenshot.md)。

长截图由原截图覆盖层直接开始。`win32/screenshot_region.rs` 从窗口区域减去物理选区，结束后还原；覆盖层保持全屏和置顶，不为滚动切换焦点或移动鼠标。`win32/scroll_input.rs` 观察选区滚轮（不转发或注入）并处理洞内右键取消。`windows/screenshot/ScreenshotScrollOverlay.tsx` 在洞外绘制指引、预览和四按钮。`screenshot/scroll_capture.rs` 采样选区像素并通过 `scroll_match` 双向配准；`document_*` 管理分块、导出和条带 OCR。完成直接复制到剪贴板，编辑或保存才打开 `screenshot-document`，复用按视口绘制的长图编辑器。`features/screenshot/scroll/` 收口长图 IPC、分块绘制和条带导出；翻译沿用既有配置、凭据和队列。

录屏沿用截图选区。录制时，同一窗口退出全屏，物理尺寸收缩为控件面板并从系统捕获中排除，以便播放器继续渲染。`screenshot/recording/` 管理会话、暂停、私有磁盘缓存和另存为，`win32/recording/` 负责 Windows Graphics Capture、D3D11 裁切缩放、Media Foundation 编码及 WASAPI 声音采集。采样包按 PCM 帧数连续拼接，设备时钟用于音画与双输入对齐。完整视频直接提交缓存文件，剪切优先复用原编码流。

- [data-storage.md](data-storage.md)：每项数据存在哪里、由哪个模块负责
- [contracts.md](contracts.md)：对外契约清单（localStorage key、事件、命令与文件格式）
- [migration-map.md](../archive/architecture/migration-map.md)：历史结构重构时旧文件到新位置的对照

## 媒体诊断与本地校准

应用诊断由 `app_log` 的有界单写入线程收口；前端 `features/diagnostics/api.ts` 仅传白名单字段，Win32 探测保持在安全封装内。覆盖面、隐私和 ZIP 结构见 [诊断日志](../investigations/diagnostic-log.md)。

`media_control/hotkeys.rs` 独立持有音乐全局快捷键的消息窗口，复用剪贴板组合键解析、`win32/hotkey` 注册与媒体 worker；前端 `features/media/useMusicShortcuts.ts` 在主窗口媒体 hook 中同步 localStorage，设置页只编辑与读取状态。快捷键冲突由设置窗口组合各领域配置，审批键始终预留。

歌词源位于 `lyrics/`：QQ 专属接口与 QRC 解密（`qqmusic.rs` / `qrc_cipher.rs`）、酷狗原生缓存（`kugou_cache.rs`）、汽水只读 LMDB 快照和 msgpackr 解码（`soda_cache.rs` / `soda_lmdb.rs` / `soda_msgpack.rs`）、网易 YRC 与共享逐字格式转换（`word_formats.rs`），统一输出增强 LRC。来源顺序、兼容缓存与限制见 [歌词源说明](../lyrics-sources.md)。

`media_control/diagnostics.rs` 只读枚举 SMTC 会话及已知播放器进程，复用 `timeline.rs` 的可信时间戳判断和 `win32/process*.rs` 的安全进程查询，文件版本读取封装在 `win32/file_version.rs`。前端 `useMediaDiagnostics.ts` 按打开面板、切换播放器与媒体事件触发五秒节流刷新，独立于媒体轮询；`MediaDiagnosticsCard` 和 `MediaCompatibilitySection` 分别显示面板提示及设置行。无时间线的歌词点击通过 `useMediaState.calibrate` 校准 `trackClock`，不改变播放器状态与 `positionAnchor`。
- `src-tauri/src/media_plugins/`：网易云精准进度插件的只读探测、固定版本下载校验、显式安装 / 卸载与安装记录；受限提权调用封装在 `win32/media_plugin_elevation.rs`，注册表探测封装在 `win32/media_plugin_registry.rs`。

## 实时金价

可选内置插件 `goldPrice` 沿用原有安装、停用和排列机制，默认未安装。收起栏的价格按钮和展开的金价页都使用 `features/gold-price/`，两个视图共用一个请求和计时器。收起栏隐藏金价后仍可从页签打开。未开启价格提醒时，没有可见的订阅者就停止轮询。开启后，主窗口的 `IslandGoldAlerts` 与界面共用行情订阅，切页、贴边或隐藏读数时仍可监测。停用或卸载插件会取消订阅。

当新鲜报价达到上下限时，按选择播放提示音或在岛上弹出 8 秒提示。小岛已展开时保留当前页，收起或贴边时打开金价页。隐藏到托盘时不拉起窗口。全屏游戏勿扰期间静音且不弹出，退出勿扰后按仍有效的行情重新判断。

`src-tauri/src/gold_price.rs` 通过 HTTPS 读取新浪财经沪金 Au99.99 行情，沿用现有代理发现逻辑。按北京时间的常规日盘、夜盘时段每 5 秒请求一次，其余时段每 60 秒一次。此策略不判断节假日。失败时逐步延长间隔至 60 秒。连续 3 分钟没有新报价会标记最近报价，请求失败会标记旧价。没有报价时不显示价格。详情显示源时间，第三方数据可能延迟。

开启金价预警后，面板区间条按统一比例尺在两端展示预警阈值与距当前价差价（已达标时高亮），未开启时保持原区间条不变。展开且页面可见时，面板通过 `get_gold_trend` 拉取东方财富上金所 `118.AU9999` 当日 1 分钟分时（开市每 60 秒刷新，休市拉取一次后停止轮询，收起或不可见立即清理定时器），在同一上金所交易时段内衔接最新实时报价，失败或点数不足时仅走势区原地降级重试，不影响实时报价与提醒。

## 记账

可选内置原生插件 `bookkeeping` 默认未安装，经插件市场安装后启用。`features/bookkeeping/` 负责纯逻辑与存储：整数分金额、记录与分类名快照、本地日期/月度统计、按需归一化 `fly-island-bookkeeping`；未安装或停用时记账界面不读取、不挂监听。展开岛「记账」页显示今日/本月汇总、单行录入与最近 5 条，`BookkeepingCalendar` 复用月份网格并按本地日期汇总全部记录，支持悬停预览和固定日期。日历明细 `BookkeepingCalendarRecords` 提供逐笔编辑与行内确认删除。日历补记、编辑与首页复用 `BookkeepingEntryForm`，补记按选中的本地日期和填写的时间生成 `occurredAt`，编辑按原 ID 更新记录。收起岛「今日支出」槽位服从插件显示开关和「外观 → 岛上的排列」，点击打开记账页；设置窗口独立「记账」页管理记录、分类、可切换月份的统计与显示开关。日历不另存数据，账目在开启插件同步后由 `sync` 处理。

## 项目

可选内置原生插件 `projects` 默认未安装，经插件市场安装后启用。`features/projects/` 负责纯逻辑、存储与导入导出格式：项目与事项的增删改、待办/进行中/验证/已完成四态与完成前状态记忆、固定排序与进度统计、按需归一化 `fly-island-projects`。展开岛「项目」页包含项目切换条、事项进度、添加事项弹窗和横向状态筛选。列表按项目恢复上次手动选择的筛选项，初次显示全部。状态下拉菜单负责切换状态，行内保留编辑按钮。岛内事项统一勾选后从筛选栏删除。岛内和设置页通过 `useProjectItemSelection.ts` 管理临时选择，`ProjectSelectionActions` 提供清空选择和确认删除入口。确认后 `deleteSelectedItems` 在写锁内比对记录并整批删除。设置窗口独立「项目」页按状态分组管理全部事项，并提供 JSON 导出与确认覆盖导入。`src-tauri/src/system/projects_transfer.rs` 只封装原生 `.json` 文件对话框读写。项目与每日待办独立。开启插件同步后，`sync` 也会同步停用时保留的项目、事项和账本。项目、记账、手动额度记录与同步共用 `lib/pluginDataLock.ts` 的写锁，保存编辑前检查原记录是否已更改。

## 时间与天气及排列预览（2026-11-19）

插件设置放在哪一页由插件目录（`features/plugins/native/catalog.ts` 的 `settings`）声明，`features/plugins/placement.ts` 算出已启用插件的栏目与分组（已安装停用的 AI 工具仍留卡），设置面板、侧栏和插件卡片只读这份结果。内置插件 `clockWeather` 通过 `features/plugins/native` 的安装态启用，并声明独立的时间与天气设置页。`features/weather/` 收口城市与缓存存储、IPC、WMO 纯映射及时间/天气叶子组件；`src-tauri/src/weather/` 封装 Open-Meteo 请求。主窗口 `useCollapsedTodo` 低频预留状态位宽度，自动长度时 `useCollapsedChrome` 测量收起栏里文字以外的部分（状态位、留白、间距），`collapsedTextMeasure` 用画布按收起栏字体量文字，宽度本身由纯函数 `collapsedWidth.ts` 计算。时间的分钟状态留在叶子中，不驱动窗口重渲染。数据与契约见对应文档。

内置 `centeredClock` 插件由 `features/centered-clock/` 提供本地格式化、设置和折叠态叶子；`useCollapsedTodo` 负责展示优先级与尺寸估算，`IslandCollapsedBar` 负责居中组合。分钟/秒更新仅留在时钟叶子，不驱动主窗口重渲染。

排列编辑器和 `IslandPreview` 共享 `features/appearance/islandPreviewStyle.ts` 的外观变量。通用排序 hook 的 FLIP/指针跟随为可选参数，仅编辑器启用；页面入口与其它调用者保持原有交互。
### 护眼休息窗口（插件 0.2.0）

`plugins/eye-care` 只负责单调时钟、空闲/全屏查询与休息动作；`plugin_host/service` 将已启用插件的有界快照转交 `src-tauri/src/eye_care`。该模块按需创建 `eye-care-rest-*`，页面入口 `?window=eye-care`，组合位于 `src/windows/eye-care`，UI 位于 `src/features/eye-care`。旧 GDI 按钮、遮罩及进程发现不再使用。`win32/eye_care.rs` 只约束这些窗口自身的层级；现有窗口标识与置顶设置保持兼容。


市场插件日历标记由 features/todos/calendar-marks 提供。设备电量的界面和绑定在 features/device-battery，原生读取在 src-tauri/src/device_battery，仅执行宿主管理的市场包。MiniMax Code 的只读会话与额度、可选审批接入位于 plugins/minimax。

倒计时显示：`components/countdown/Countdown.tsx` 与护眼休息面板复用 `lib/useCountdown.ts`，剩余秒数、下一刷新边界与格式化由 `utils/countdown.ts` 计算。按绝对截止时间刷新，隐藏时停止定时，恢复可见时校准；不新增后台 IPC 或持久化。

无线设备电量的音频枚举/切换位于 plugins/wireless-battery/src/audio.rs（事务与回滚）和 src/win32/audio.rs（COM 安全封装），不把原生依赖加入宿主。features/plugins/PluginAudioOutputSettings 与 usePluginAudioOutputs 通过既有 action 读取并校验快照，windows/settings 依据目录 settings.audioOutputs 组合控件，仍使用既有插件偏好存储。岛内页面由 features/device-battery/WirelessBatteryDashboard 适配既有 panel 行，复用 DeviceDashboard.css 的双列卡片与音频区；经 features/plugins/index.ts 公开入口读取快照和动作。IslandPages 按启用状态按需加载，expandedHeight 使用与 device-battery 相同的 420px 高度上限，不修改通用 PluginPanel 或 API v1。

无线设备电量 0.2.5 把发现与展示确认分开：plugins/wireless-battery/src/alerts.rs 管理待展示批次、事件令牌和持久化已确认集合，离线/恢复读数撤销待提醒事件；alerts/tests.rs 覆盖状态机与写入失败。宿主 features/messages/pluginNoticeReceipt.ts 识别通知动作约定，useDeferredBatteryNotice.ts 在既有消息仲裁后等待空位；usePluginNoticeReceipt.ts 检查窗口可见性和真实 DOM 可见帧后回传既有 action。收起消息、自动展开阅读器和可视消息卡片分别在 CollapsedMessageContent、MessageNoticeReader、PluginNotificationCard 确认；MessagesPanel 的 isOpen 防止收起时保留的 DOM 消耗提醒。不新增 Rust 宿主依赖、Tauri 命令或 API v1 字段。

无线设备电量的回执能力由 plugin_host/storage.rs 的 runtime_settings 注入，旧宿主未注入时插件使用兼容通知路径。usePluginAudioOutputs 将操作错误与后台读回分离，进行中的动作不被发布触发的枚举取消；useIslandNotices 通过同一个 useHeldPreview 机制分别保留普通消息和低电量消息，并优先显示普通消息。设备退出、通知撤销或不可展示状态会释放低电量保留项。

## 独立签名插件

发布者自行分发平台包。设置窗口的 `ExternalPlugins` 通过 `features/plugins/api.ts` 请求原生文件预览、指纹确认、安装升级和账号交互。后端 `plugin_host/external.rs` 复用原有验签、暂存与安装机制，`plugin_host/account.rs` 将会话保存在系统凭据中。主窗口和设置窗口共享公开快照，消息页按来源展示当前页和总数，灵动岛只根据摘要时间触发提醒。业务连接和消息合并由插件进程维护。参见[接口契约](contracts.md#插件-api-v1)和[存储约定](data-storage.md#插件-api-v1)。
