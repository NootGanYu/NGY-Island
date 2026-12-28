# 店管家推送插件 Spec

- **状态**：已实现（2026-12-22，待京东云部署与双端真机联调）
- **插件形态**：内置原生插件 `dianguanjia`（显示名：**店管家**），编入 `ngy-island` 主程序，macOS 与 Windows 双端共用
- **UI 原型**：[交互原型](prototypes/dianguanjia/index.html) · [交互蓝图](prototypes/dianguanjia/blueprint.md)
- **相关现有文档**：[跨设备同步插件](todo-sync.md) · [对外契约](architecture/contracts.md) · [数据存放位置](architecture/data-storage.md) · [插件架构](architecture/plugins.md) · [灵动岛设计](design/island.md) · [设置设计](design/settings.md) · [多语言界面](i18n.md)

---

## 1. 背景、定位与边界

### 1.1 目标
在 `NGY-Island` 内新增内置原生插件 **「店管家」**，由灵动岛侧（上游）制定明确的推送规则、接收端存储与展示契约，店管家后端（下游，`OperationBench`）按规则向固定接口上报提醒事件与实时状态快照，桌面灵动岛实时展示。

### 1.2 核心边界（已拍板）
- **专用定制，契约解耦**：插件专门给店管家使用，名称就是「店管家」；但不耦合店管家内部表结构或数据来源——我们只定义推送协议与结构化展示原语，店管家想推什么指标/提醒由下游自己决定。
- **与现有 `OperationBench/notch` 并存**：不改动 `OperationBench/notch`（`ext.operationbench.notifications` 独立 `.ngy` 包）；本插件跑通后由所有者决定何时切换或退役 `notch`。
- **「消息」页不包含店管家信息（明确约束）**：
  - 展开态顶栏「消息」页签**不**增加「店管家」来源标签，也**不**计入店管家未读数（保持原有 QQ / 微信 / 邮箱）；
  - 店管家的全部信息（状态概览 + 提醒事件流 + 未读红点）**仅**收口在顶栏 **「店管家」** 页签内，通过二级分段 Tab 切换 **「概览」** / **「提醒」**；
  - 实时预警和严重报警触发 1 秒的折叠岛计数提示，点击后直接展开到 **「店管家 → 提醒」**。
- **单向只读 + 可选安全外链**：只接收与展示；可选附带 `https://` 外链供系统浏览器打开。**不**向店管家回传已读状态，**不**提供回调写操作。
- **统一邮箱身份，开关解耦**：店管家、灵动岛、小程序始终使用**同一个邮箱账号**。店管家复用小岛经服务端验证的会话和服务器地址。登录成功后即使本机无法保存会话，推送也会自动连接。重连使用进程缓存，关闭待办和笔记同步不影响订阅。
- **按通道（Channel）建模**：一期只服务所有者自己的多台桌面设备（Mac / Windows）订阅同一通道，但数据模型与接口按 `channel` 设计，不写死单用户。

### 1.3 非目标
- 不在本期改造 `OperationBench` 下游代码（下游按本文第 3 节契约自行接入）。
- 不允许服务端或插件直连店管家 MySQL 数据库。
- 不支持HTML/自定义 CSS/脚本注入；下游推送的文本一律按纯文本安全渲染。
- 不新建 `GLOSSARY.md` 与 `docs/adr/`。

---

## 2. 网络拓扑与安全架构

两套服务同机部署在京东云，桌面灵动岛运行在个人 Mac / Windows 上，链路明确拆为两段：

```text
[店管家后端 (宿主机)]
        │
        │ ① 同机内网 HTTP（无需 HTTPS，不出网卡）
        │    Authorization: Bearer <DIANGUANJIA_PUSH_TOKEN>
        ▼
[sync-server (Docker 127.0.0.1:18091)]  ── SQLite 独立表 dgj_*
        │
        │ ② 公网 HTTPS + SSE（复用现有域名与证书）
        │    Authorization: Bearer <用户统一邮箱 session token>
        ▼
[ngy-island 桌面端 (Mac / Windows)]
```

### 2.1 Nginx 隔离要求（关键安全红线）
现有 `sync-server/deploy/nginx/ngy-sync.location.conf` 会将 `/ngy-sync/` 整体转发到 `127.0.0.1:18091/`。上线时**必须**新增：

1. **封死内网推送路径**（禁止公网触达）：
   ```nginx
   location ^~ /ngy-sync/internal/ {
       return 403;
   }
   ```
2. **新增 SSE 专用长连接路由**（避免 30s 读超时断流）：
   ```nginx
   location = /ngy-sync/api/v1/dianguanjia/stream {
       proxy_pass http://127.0.0.1:18091/api/v1/dianguanjia/stream;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header Connection "";
       proxy_buffering off;
       proxy_cache off;
       proxy_read_timeout 120s;
       add_header Cache-Control "no-store" always;
       add_header X-Accel-Buffering "no" always;
   }
   ```

### 2.2 环境变量（`sync-server`）
| 变量 | 必填 | 说明 |
|---|---|---|
| `NGY_SYNC_DGJ_ENABLED` | 否（默认 `false`） | 总开关；关闭时所有 `/internal/dianguanjia/*` 与 `/api/v1/dianguanjia/*` 返回 `404`。 |
| `NGY_SYNC_DGJ_PUSH_TOKEN` | 开启时必填 | 下游店管家内网推送 Bearer Token（≥32 字节随机值，常量时间比对，不落日志）。 |
| `NGY_SYNC_DGJ_ALLOWED_EMAILS` | 否 | 逗号分隔的允许订阅邮箱列表；未配置时拒绝订阅或仅允许显式登记的通道（默认 fail-closed，推荐配置）。 |

---

## 3. 服务端数据模型与推送契约（`sync-server`）

新增独立模块 `sync-server/src/dianguanjia/` 与迁移文件，表前缀 `dgj_`，与现有 `users`/`sessions`/`sync_docs` 业务隔离。

### 3.1 SQLite 表结构
- `dgj_panels`
  - `channel TEXT PRIMARY KEY`（规范化小写邮箱，如 `owner@fbkjsj.cn`）
  - `revision INTEGER NOT NULL`（通道级单调递增游标，panel 与 event 变更共用或分开维护 `dgj_channels.cursor`）
  - `payload_json TEXT NOT NULL`（校验后的状态快照 JSON）
  - `updated_at INTEGER NOT NULL`（下游上报的真实 Unix 毫秒）
  - `received_at INTEGER NOT NULL`（服务端落盘 Unix 毫秒）
- `dgj_events`
  - `channel TEXT NOT NULL`
  - `event_id TEXT NOT NULL`（下游幂等 ID）
  - `seq INTEGER NOT NULL`（通道内单调递增序号，用于 SSE 游标补拉）
  - `group_key TEXT`（可选，用于批量撤销同类告警）
  - `level TEXT NOT NULL`（`info` | `warning` | `critical`）
  - `category TEXT NOT NULL`（短标签，≤32 字节）
  - `title TEXT NOT NULL`（纯文本，≤160 字符）
  - `body TEXT NOT NULL`（纯文本，≤1000 字符）
  - `url TEXT`（可选，严格校验 `https://`，无内嵌凭据）
  - `occurred_at INTEGER NOT NULL`（真实 Unix 毫秒）
  - `received_at INTEGER NOT NULL`
  - `resolved_at INTEGER`（非空表示下游已撤销/解决）
  - `PRIMARY KEY (channel, event_id)`
- **留存与清理**：每次写入或定期清理，每个 `channel` 最多保留 **最近 200 条** 或 **7 天内** 的事件（先到先清理）。

### 3.2 内网推送接口（下游店管家调用，Bearer `<NGY_SYNC_DGJ_PUSH_TOKEN>`）

基础地址：`http://127.0.0.1:18091/internal/dianguanjia/v1`

1. **推送提醒事件**：`POST /events`
   - 请求体（上限 32 KiB）：
     ```json
     {
       "channel": "owner@fbkjsj.cn",
       "eventId": "evt_20261222_009",
       "groupKey": "cpc:shop-02",
       "level": "warning",
       "category": "cpc",
       "title": "招牌拌饭（软件园店）点金余额不足",
       "body": "当前账户余额 ¥48.20，低于预警线 ¥100。",
       "occurredAt": 1797953600000,
       "url": "https://fbkjsj.cn:18083/merchant/cpc?shop=02"
     }
     ```
   - 幂等语义：同 `(channel, eventId)` 重复推送返回 `200 { "status": "duplicate", "seq": <已有 seq> }`，**不**再次广播、**不**触发重复弹窗。
   - 新增成功返回 `201 { "status": "accepted", "seq": <新 seq> }` 并广播 SSE `event` 消息。

2. **撤销/解决提醒事件**：`POST /events/resolve`
   - 请求体（`eventId` 与 `groupKey` 至少填一个）：
     ```json
     { "channel": "owner@fbkjsj.cn", "groupKey": "cpc:shop-02" }
     ```
   - 将匹配且未解决的事件标记 `resolved_at = now`，返回 `200 { "resolved": <数量>, "seq": <新 seq> }`，并广播 SSE `resolve` 消息。

3. **全量更新状态面板快照**：`PUT /panel`
   - 请求体（上限 64 KiB，全量替换旧快照）：
     ```json
     {
       "channel": "owner@fbkjsj.cn",
       "collapsedText": "3 条待处理",
       "headline": "3 家门店需要处理",
       "subtitle": "美团 14 家营业中 · 淘闪购 6 家营业中 · 2 家推广告警",
       "tone": "warning",
       "updatedAt": 1797953600000,
       "ttlSeconds": 300,
       "metrics": [
         { "label": "待处理", "value": "3" },
         { "label": "今日预计收入", "value": "¥12,480", "delta": "+8.4% 较昨日", "tone": "success" }
       ],
       "rows": [
         {
           "id": "shop-01",
           "title": "黄焖鸡米饭（大学城店）",
           "detail": "美团登录态已过期，采集与评价同步已暂停",
           "value": "待重登",
           "badge": "会话过期",
           "tone": "danger",
           "url": "https://fbkjsj.cn:18083/merchant/sessions?shop=01"
         }
       ]
     }
     ```
   - 校验约束：`collapsedText` 可选（≤32 字符）；`headline` 必填（≤120 字符）；`subtitle` 可选（≤200 字符）；`tone` ∈ `normal | warning | danger`；`metrics` ≤ 6 项；`rows` ≤ 20 项（`id` 唯一非空）；`ttlSeconds` 可选（10..=86400）；所有 `url` 严格仅允许 `https://` 且拒绝内嵌凭据；拒绝未知字段（或按需严格校验），所有字符串禁含 `\0`。
   - 返回 `200 { "status": "saved", "seq": <新 seq> }` 并广播 SSE `panel` 消息。

### 3.3 桌面端订阅接口（公网 HTTPS，Bearer `<统一邮箱 session token>`）

基础地址：`<serverUrl>/api/v1/dianguanjia`

服务端从已验证的 `session` 取出 `user.email`，规范化小写后作为 `channel`，并核对 `NGY_SYNC_DGJ_ALLOWED_EMAILS`；不在允许列表返回 `403 forbidden`。

1. **拉取快照与未解决事件**：`GET /snapshot`
   - 返回 `200 { "channel": "...", "cursor": 42, "panel": <Panel|null>, "events": [<未解决事件倒序>] }`。
2. **SSE 实时流**：`GET /stream?since=<cursor>`
   - 事件类型：
     - `ready`：`{ "cursor": <当前游标>, "baseline": true }`（连接建立确认）
     - `panel`：`{ "seq": ..., "panel": <完整快照> }`
     - `event`：`{ "seq": ..., "event": <新增事件> }`
     - `resolve`：`{ "seq": ..., "eventIds": [...], "groupKey": "..." }`
     - `heartbeat`：每 25s 一次（`{ "ts": <unix ms> }`），防止代理空闲断流。
   - 若 `since` 落后超过当前留存窗口，服务端先发 `reset` 事件提示客户端重调 `GET /snapshot`。
3. **统一错误格式**：`{"error":"<code>"}`，常见码 `unauthorized`、`forbidden`、`invalid_request`、`payload_too_large`、`disabled`。所有响应带 `Cache-Control: no-store`。

---

## 4. 桌面端接入清单（`ngy-island`）

### 4.1 Rust / Tauri（`src-tauri/src/`）
- 新增 `src-tauri/src/system/dianguanjia_push/`（与 `todo_cloud_sync` 同层，通过 `todo_cloud_sync::load_current_session` 获取共享会话与 `serverUrl`，**不**依赖待办同步开关）：
  - 管理单飞 SSE 长连接（插件未安装/停用/未登录时零请求、零后台任务）；
  - 断线退避重连（1s → 2s → 5s → 15s → 30s 上限），重连后按 `since=cursor` 补拉或 `reset` 全量重拉；
  - 校验所有 `url` 必须为 `https://` 且无内嵌凭据后才放行打开系统浏览器；
  - `tauri` 命令：`dianguanjia_snapshot()`、`dianguanjia_set_enabled({ enabled })`、`dianguanjia_reconnect()`、`dianguanjia_open_url({ url })`（仅接受 `https://`）；
  - `tauri` 事件：`dianguanjia-state-changed`（载荷不含 token，携带状态、cursor、panel、events、`isLive` 标记用于区分冷启动补拉与新到达事件）。
- 在 `lib.rs` 注册命令，同步更新 `docs/architecture/contracts.md` 与 `docs/architecture/data-storage.md`。

### 4.2 前端（`src/`）
- 插件目录：`src/features/plugins/native/catalog.ts` 新增 `NativePluginId` `"dianguanjia"`，`settings: { placement: "standalone" }`，双端可用（不受 Windows 独占门控）。
- 新领域目录：`src/features/dianguanjia/`：
  - `api.ts`（类型化 Tauri IPC 封装）
  - `storage.ts`（本机 `localStorage` 偏好，不参与跨设备同步）：
    - `fly-island-dianguanjia-settings`：`{ notifyFilter: "all" | "important" }`（旧版预览偏好，保留原值。新版通过 `collapsedHidden` 控制报警显示）
    - `fly-island-dianguanjia-read-ids`：本机已读 `eventId` 数组（上限 500，超出按旧清理）
  - `useDianguanjia.ts`（订阅状态、计算未读数、冷启动防轰炸、TTL 过期判断、生成折叠岛预览请求）
  - `DianguanjiaPage.tsx` + `DianguanjiaPage.css`（展开态「店管家」独立页，含二级分段 Tab `概览` / `提醒`、KPI 网格、明细行、空/加载/断连/未登录/过期态）
  - `DianguanjiaSettings.tsx`（侧栏「功能 → 店管家」，显示统一邮箱绑定状态、SSE 连接状态、折叠岛报警数显示开关、只读契约示例）
- 接入点：
  - `src/windows/island/`：顶栏新增独立页签 `dianguanjia`（接入 `pageOrder` / `pageDrawer`，带未读红点）；
  - **禁止改动** `src/features/messages/` 添加店管家标签或未读数；
  - 折叠岛的 `dianguanjia` 位置沿用 `collapsedLayout` / `collapsedHidden`，可在「外观 → 岛上的排列」拖动或隐藏。已连接或重连时，按有效快照的 `metrics` 中标签为「待处理」的整数值显示图标和数量。旧快照缺少该指标时只兼容「N 条待处理」格式的 `collapsedText`。零条、数据过期或空间不足时不占宽。点击角标打开提醒列表。
  - 通知预览：仅 `isLive === true` 且等级为 `warning` 或 `critical` 的新事件触发，遵守现有预览优先级与免打扰设置。整行显示未读且未解除的报警数量，连续报警合并，最后一条到达 1 秒后恢复。点击预览直接展开并切到 `dianguanjia` 页的 `提醒` 子视图。
  - 多语言：补齐 `zh-CN` / `en` / `es` / `ja` / `ko` 五语静态文案（动态推送文本原样纯文本显示）。
- 视觉与样式：严格沿用 `src/styles/tokens.css` 深浅色双套语义变量，店管家专属强调色深色 `#f59e0b` / 浅色 `#d97706`，图标统一用 `lucide-react`（如 `Store`、`ExternalLink`、`WifiOff`、`Clock`、`Check`、`Copy`），列表区使用细圆角深浅适配滚动条。

---

## 5. 冷启动、异常态与性能准则

- **冷启动防轰炸**：首次打开/登录/重连补拉的 `snapshot` 历史未解决事件**只入列表、不弹折叠岛预览**；仅对 SSE `event` 实时推送到达的新预警和严重报警触发预览。
- **TTL 过期**：`Date.now() - panel.updatedAt > panel.ttlSeconds * 1000` 时，面板顶部徽章切换为「数据已过期」、提示检查下游推送任务，KPI 与明细行灰显（不隐藏已有数据）。
- **未安装 / 停用 / 未登录**：零 SSE 连接、零定时器、折叠岛槽位与顶栏页签隐藏。
- **安全校验**：所有外链 `https://` 白名单校验，拒绝 `javascript:` / `http:` / `file:` / 内嵌凭据；所有文本纯文本渲染不走 HTML 注入。
- **文件规模**：遵守仓库单文件行数上限（`.ts`/`.tsx` ≤ 400 行，`.css` ≤ 500 行，`.rs` 生产代码 ≤ 800 行）。

---

## 6. 实施步骤与验收清单

### 6.1 实施顺序
1. `sync-server`：新增 SQLite 迁移、`dianguanjia/` 模块（鉴权、内网推送、事件留存/撤销、快照全量替换、SSE 广播与补拉）、Nginx 片段更新与集成测试。
2. `src-tauri`：新增 `system/dianguanjia_push/`，复用 `todo_cloud_sync::session`，实现 SSE 客户端、退避重连、冷启动 `isLive` 区分、外链校验与命令/事件注册。
3. `src`：登记原生插件 `dianguanjia`、实现 `features/dianguanjia/`、接入 `pageOrder`/`pageDrawer` 与 `collapsedLayout`、补齐五语文案、更新 `docs/architecture/contracts.md` 与 `docs/architecture/data-storage.md`。
4. 下游 `OperationBench`：按第 3.2 节契约向京东云同机 `http://127.0.0.1:18091/internal/dianguanjia/v1/...` 对接推送。

### 6.2 必跑验证与验收
- `sync-server`：`cargo test --manifest-path sync-server/Cargo.toml`、`cargo clippy --manifest-path sync-server/Cargo.toml --all-targets -- -D warnings`
  - 覆盖：公网/错误 Token 拒绝内网推送、重复 `eventId` 幂等不重复广播、按 `eventId`/`groupKey` 撤销、200 条/7 天清理、panel 校验与全量替换、邮箱白名单鉴权、SSE 实时推送与 `since` 补拉/`reset`。
- 前端：`pnpm check` + `pnpm build` + `pnpm test:regression`（覆盖折叠岛排列、顶栏圆点、`消息`页不含店管家入口）。
- 原生：`cargo test --manifest-path src-tauri/Cargo.toml` + `pnpm tauri build --no-bundle`。
- 部署与联调：
  - 验证公网 `GET/POST https://fbkjsj.cn/ngy-sync/internal/dianguanjia/v1/events` 返回 `403`；
  - 验证同机 `127.0.0.1:18091` 带正确 Token 推送后，Mac / Windows 双端灵动岛 ≤ 1s 收到；
  - 验证深浅色、折叠态（待处理数量、清零、空间不足、手动隐藏）、报警数与 1 秒贴边收回、预览弹条点击直达「店管家 → 提醒」、冷启动历史不补弹、TTL 过期灰显、长文案不溢出、未登录/断连/空态/加载态、停用后零网络请求。
