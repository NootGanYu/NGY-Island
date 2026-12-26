# 跨设备同步插件

在「设置 → 插件」安装并启用「跨设备同步」，再打开同名设置页。默认服务地址为 `https://fbkjsj.cn/ngy-sync`，也可使用自建服务。每台设备单独登录同一服务器的同一账号。登录或注册成功会自动开启同步，先拉取云端，再合并本机已有数据。退出账号会保留本机业务数据，换账号登录会把这些本机数据也并入新账号。

**先升级所有设备。** 原先开启待办同步的设备升级后保留登录和原同步范围。在同步页点击「开启插件同步」后才会把其他插件数据并入账号。账号首次写入 v2 后，旧客户端会暂停同步以避免覆盖新数据。原有服务端可以继续使用。

| 内容 | 同步行为 |
|---|---|
| 基础模块与内置插件 | 同步已开启、已安装但关闭、未安装三种状态。同步插件自身由本机控制，不支持的功能保持云端原值，下架的插件不会在新设备自动安装。 |
| 待办 | 今日待办、每日笔记、计划待办和归档历史。 |
| 项目与记账 | 项目、事项、状态、备注、账目、收支分类与折叠显示开关。当前选中项目、各项目筛选和导入标记留在本机。 |
| AI 工具账号 | 登录同一小岛账号的桌面设备同步手动记录和 Antigravity 自动记录。同步内容包括账号 ID、别名、7 天额度重置时间、备注和删除标记。各设备按本地时区显示同一时刻。两个设备同时更新同一自动账号的重置时间时保留较晚的时间。剩余百分比、当前登录状态和额度环筛选留在本机。 |
| 跨设备偏好 | 通过 `features/sync/preferences.ts` 列出的字段同步，包括天气城市、上下班时间和薪资、金价提醒、翻译方向、部分消息、截图与显示选项。 |
| 独立安装的插件包 | 同一市场插件在本机已安装且受支持时，恢复开关及清单定义的布尔、数字和选项配置。不会下载或启动未安装的程序，不传开发插件、自由文本或秘密字段。 |

剪贴板历史、消息正文、设备路径、系统授权、凭据、快捷键、计时器、运行状态和缓存留在本机。HTTPS 保护传输，服务端数据库及备份中的业务数据未额外加密。请使用独立密码。每个账号整份文档的默认上限为 4 MB。

## 账号与会话

- 多账号：邮箱 + 密码注册/登录；注册需要服务端环境变量 `NGY_SYNC_REGISTRATION_CODE` 提供的邀请码，未配置时服务端关闭注册。
- 密码使用 Argon2id（生产参数 m=19 MiB、t=2、p=1）哈希后存入服务端 SQLite；服务端不保存明文密码。
- 登录成功后服务端返回 32 字节随机 Bearer token，只在数据库保存 SHA-256；令牌默认 180 天过期，退出登录会删除会话。
- 在「设置 → 跨设备同步」登录一次小岛，主窗口、设置窗口和已启用的[店管家](dianguanjia-push.md)共享服务端验证的会话。登录后的轮询、推送和重连使用内存缓存。
- 同步关闭时打开设置只查询当前进程的登录状态。没有已登录账号时可点击「读取账号」静默恢复。店管家可独立恢复和使用账号，关闭待办和笔记同步不影响订阅。
- 需要登录时，客户端尝试一次静默恢复。旧条目无法读取时停止自动重试，直接显示登录表单。重新登录后可以另存新条目。系统无法静默保存时，本次登录仍然有效，下次启动需要重新登录。
- 登录会话只持久化到系统凭据库。密码和邀请码不落盘。条目标记和旧版兼容规则见[数据存放位置](architecture/data-storage.md)。
- 切换账号时店管家清空旧面板和提醒。旧请求返回的 401 只使该请求对应的当前会话失效。
- 退出登录先清空本机会话，标记已退出并尝试静默删除当前凭据，再在后台通知服务端。同步开关关闭，本机同步 baseline/pending 清空，关闭开关或切换账号会取消在途同步。

## 同步模型

服务端把每个用户的数据当作一个不透明 JSON 文档，带单调递增的 `revision`。v2 沿用原来的 API 和版本控制，在下面的 v1 待办文档上把 `v` 改为 `2` 并增加 `plugins`。只启用原同步范围的客户端继续读写 v1。

- `plugins.switches` 按插件 ID 存放 `on`、`off`、`absent`，`preferences` 按白名单投影。首次同步采用云端已有开关及偏好，此后按字段比较共同基线。
- `plugins.preferences.manualQuotaResets` 是可选字段。`records` 按工具和记录 ID 合并，`removed` 按工具保存已删除的 ID。旧文档缺少该字段时保留已有记录，明确删除优先于并发编辑。同一记录的不同字段可独立合并，同时修改同一字段时先采用云端值，可在同步设置里改选本机值。单个工具合并后超过 20 条会暂停本次同步，清理多余记录后可重试。手机和小程序不读取这些记录。
- `plugins.projects`、`items`、`bookkeeping.records` 按 ID 合并。项目和事项同时修改时按更新时间取较新记录，账目同时修改时优先保留本地修改。分类按名称合并。删除优先，删除项目也删除其下事项，`plugins.removed` 保存三类记录的删除 ID。
- 从项目备份恢复时，已在本机同步基线中标记删除的项目或事项会获分配新 ID，项目引用和选中项随之更新。
- 应用前重新检查本地数据，在项目、记账与 AI 工具账号共用的写锁内保存。写入失败不推进基线，下轮重取并合并。旧的 pending 日志只覆盖待办部分。不同平台均保留本机不支持的云端开关和配置。


```json
{
  "v": 1,
  "days": {
    "YYYY-MM-DD": { "todos": [], "dailyNote": "" }
  },
  "scheduledTodos": [],
  "removed": { "days": { "YYYY-MM-DD": ["todo-id"] }, "scheduled": ["scheduled-id"] }
}
```

- `days` 同时容纳今日、归档历史与晚于本机今天的待用日期；当前日由本地 `currentTodoDate` 对应，晚于今天的远端日期存入 `fly-island-todo-sync-future`，不进入历史列表，本机跨天时再与结转待办按 id 合并进新一天。
- 忽略 `kind === "update"` 的更新提示待办；不同步 `savedAt/savedToDisk/filePath` 等本机元数据。
- `removed` 是删除墓碑：删除优先于并发编辑，且不会自动清理；重新添加同一条待办使用新 id。计划待办到期迁入今日列表时保留 id，同时写入 `removed.scheduled`（本机另用 `fly-island-todo-sync-tombstones` 显式记录到期迁移与删除，首次同步也能阻止旧设备复活）。
- 合并为三方合并（`src/features/todo-sync/merge.ts`）：
  - `title`、`completed`、`remindAt`、`createdAt`、整日 `dailyNote` 按 base/local/remote 字段合并；`remindAt` 清空也算变化；冲突时保留本机值（`preferLocal`，即最后成功提交者胜出）并显示冲突提示。
  - 顺序按三方变化合并；双方都重排且不同则冲突并保留本机顺序。
  - 没有 baseline 的首次同步按日期和 id 取并集，不把缺失当作删除。
  - 合并和应用回本地时丢弃既无待办也无笔记且不是本机当前日的空日期，删除历史某日最后一条待办后不会在同步中重建空归档。
  - 提交成功后 baseline 保存服务器刚接受的结果（含 revision），另一台设备下次拉取时以 baseline 为基准接受胜者，避免来回抖动。
- 远端内容应用回本地时：今日待办/笔记写回现有 state 并清除旧保存签名（现有自动保存或 Markdown 文件同步会重新写盘、恢复 `savedToDisk`）；归档保留本机 `savedToDisk/filePath`；计划待办按 id 合并，到期迁移继续走 `useScheduledTodos`。
- 编辑中（标题输入、拖拽、每日笔记/输入框聚焦）暂缓应用远端变更，2 秒后重试；纯本地修改仍可上传。
- 应用远端前先把目标数据同步写入现有 localStorage key（待办、每日笔记、归档、计划待办、未来日期），任一写入失败则返回 `todo-sync:storage`，不更新 React state、不更新 baseline、保留 pending 恢复日志；全部写入成功后才更新状态与 baseline。Markdown 文件导入与远端应用共用同一串行写入队列。
- 单飞运行：启动、数据变化 debounce 1.5 秒、每 30 秒轮询（`?since=revision`，相同返回 304）、窗口 focus/online/visibility、手动「立即同步」触发；同步关闭或未登录时不发请求、不注册定时器。409 时使用最新远端重算（最多 3 次提交）。

## 本机存储（新增，不改变既有待办 key/格式）

| key / 服务 | 内容 |
|---|---|
| `fly-island-sync-account` | 本机已同意扩展同步的 `serverUrl#userId`，退出时清除 |
| `fly-island-sync-migrated` | 旧版待办同步入口已迁移的一次性标记 |
| `fly-island-todo-sync` | `"true"` 才开启同步，默认关闭；设置修改通过 DOM 事件 `fly-island-todo-sync-changed` 与跨窗口 `storage` 事件同步 |
| `fly-island-todo-sync-state` | `{ status: "idle" \| "syncing" \| "error", lastSyncedAt, errorCode, conflicted? }`；事件 `fly-island-todo-sync-state-changed` |
| `fly-island-todo-sync-baseline` | `{ accountKey, revision, snapshot }`，按 `serverUrl#userId` 隔离 |
| `fly-island-todo-sync-pending` | 应用远端快照前的恢复日志；启动时先幂等重放再同步 |
| `fly-island-todo-sync-future` | 晚于本机今天的远端日期文档 |
| `fly-island-todo-sync-tombstones` | 本机显式记录的计划待办墓碑 id 数组（到期迁移与删除） |
| `fly-island-todo-sync-request` | 设置窗口写入的立即同步请求 nonce（事件 `fly-island-todo-sync-requested`） |
| `fly-island-todo-sync-session` | 登录态变化信号 nonce（事件 `fly-island-todo-sync-session-changed`） |
| 系统凭据 `com.ngyisland.shell.dev.todo-sync` | 登录会话 JSON，仅 Rust 侧读取。本机 `sync-session-slot` 仅记录条目名称或退出标记 |

配额写失败会返回 `todo-sync:storage` 并停止应用/保存，不会静默丢数据：远端应用失败时保留 pending 恢复日志且不推进 baseline，下次同步先重放。

## Tauri 命令

前端封装在 `src/features/todo-sync/api.ts`，Rust 实现在 `src-tauri/src/system/todo_cloud_sync/`：

- `sync_clipboard_enabled({ enabled? })` 只读取或调整剪贴板记录开关，不返回历史条目。拉取和提交携带 `accountKey`，原生端核对当前会话，防止切换账号时把请求发到另一个账号。
- `todo_sync_status({ interactive?: boolean, cachedOnly?: boolean })` → `{ serverUrl, email, userId, temporary?: true } | null`，只查缓存时传 `cachedOnly: true`，主动重试也保持静默
- `todo_sync_register({ serverUrl, email, password, inviteCode })` / `todo_sync_login({ serverUrl, email, password })` → 会话信息，无法保存时带有 `temporary: true`
- `todo_sync_logout()` → 尽力调用服务端登出并删除本地会话
- `todo_sync_fetch({ sinceRevision, accountKey? })` → `{ changed, revision, updatedAt, data? }`（304 映射为 `changed: false`）
- `todo_sync_push({ baseRevision, data, accountKey? })` → `{ status: "saved", revision, updatedAt } | { status: "conflict", revision, updatedAt, data }`

错误统一为 `todo-sync:<code>`：`network`、`timeout`、`unauthorized`、`not_signed_in`、`invalid_url`、`storage`、`credential_access`、`response`、`invalid_credentials`、`invalid_invite`、`registration_closed`、`email_taken`、`payload_too_large`、`invalid_request`、`version`、`conflict` 或 `http:<status>`（另有内部取消码 `cancelled`，不写入错误状态）。错误信息不包含密码、令牌或请求体；收到 401 会清除对应的当前会话缓存，尝试静默删除失效凭据，并通知设置窗口刷新登录态。服务器地址必须是 `https://`（仅 `localhost`/`127.0.0.1` 允许 http 用于本地开发），拒绝内嵌凭据、查询与 fragment，保留子路径；请求不跟随重定向，连接超时 5 秒、总超时 20 秒，响应上限约 4.25 MiB。

## 服务端 API（`sync-server/`）

Nginx 去掉 `/ngy-sync/` 前缀后转发到服务（默认监听 `127.0.0.1:18091`）：

| 方法与路径 | 说明 |
|---|---|
| `GET /health` | `200 {"status":"ok"}` |
| `POST /api/v1/auth/register` | `{ email, password, inviteCode }` → `201 { token, user: { id, email } }`；邀请码错误 403 `invalid_invite`，未配置注册码 403 `registration_closed`，重复邮箱 409 `email_taken`，密码要求 8–200 字符（否则 400） |
| `POST /api/v1/auth/login` | `{ email, password }` → `200 { token, user }`；失败或密码长度不在 8–200 字符统一 401 `invalid_credentials`（未知邮箱也做假校验） |
| `POST /api/v1/auth/logout` | Bearer → `204`，删除当前会话 |
| `GET /api/v1/auth/me` | Bearer → `200 { user }` |
| `GET /api/v1/sync?since=N` | Bearer → `200 { revision, updatedAt, data }`；`since` 等于当前 revision（含空账户 `since=0`）返回 `304` |
| `PUT /api/v1/sync` | Bearer `{ baseRevision, data }` → `200 { revision, updatedAt }`；revision 不匹配返回 `409 {"error":"conflict","revision","updatedAt","data"}`；`data` 必须为 JSON 对象且 ≤4 MiB，超限 413 `payload_too_large` |

- 数据表：`users(id, email UNIQUE, password_hash, created_at)`、`sessions(token_hash PRIMARY KEY, user_id, created_at, expires_at)`、`sync_docs(user_id PRIMARY KEY, revision, updated_at, data)`；SQLite WAL、`busy_timeout`、外键。
- 写入在 `BEGIN IMMEDIATE` 事务中比较 `baseRevision` 并递增 revision；所有响应（含 404/405/框架错误）带 `Cache-Control: no-store`；无 CORS（原生客户端直连）。
- 认证接口请求体上限 64 KiB（登录在哈希校验前校验密码长度）；每次鉴权会清理已过期会话；同步接口请求体上限约 4.06 MiB。
- 错误响应格式 `{"error":"<code>"}`；日志不记录密码、邀请码、令牌或请求体。
- 环境变量：`NGY_SYNC_BIND`（默认 `127.0.0.1:18091`，容器内 `0.0.0.0:18091`）、`NGY_SYNC_DB`（默认 `/data/ngy-sync.sqlite`）、`NGY_SYNC_REGISTRATION_CODE`（缺省关闭注册）、`NGY_SYNC_SESSION_DAYS`（默认 180，1–3650）。小程序同步另有 `NGY_SYNC_MOBILE_ENABLED`、`NGY_SYNC_MOBILE_ALLOWED_EMAILS`（逗号分隔白名单，留空不限制）、`NGY_SYNC_MOBILE_SESSION_DAYS` 等开关，详见 [微信小程序开发计划](wechat-mini-plan.md)。
- 二进制支持 `ngy-sync-server backup <destination>`，使用 SQLite 在线备份 API 生成一致备份。

## 自部署

`sync-server/deploy/` 提供 Docker Compose、`.env.example`、备份脚本与 Nginx location 片段：

1. 将 `sync-server/` 复制到服务器 `/opt/stacks/ngy-sync/src`（或仓库对应位置），把 `deploy/compose.yml` 放在 `/opt/stacks/ngy-sync/compose.yml`。
2. 创建数据目录并交给容器用户（UID/GID 10001，容器非 root 运行；否则首次启动无法写 SQLite 和备份）：`sudo mkdir -p /opt/stacks/ngy-sync/data/backups && sudo chown -R 10001:10001 /opt/stacks/ngy-sync/data && sudo chmod 750 /opt/stacks/ngy-sync/data/backups`。
3. 复制 `.env.example` 为 `.env`（`chmod 600`），写入随机邀请码 `NGY_SYNC_REGISTRATION_CODE`；不要在公开仓库提交 `.env` 或邀请码。
4. `docker compose up -d --build`；容器只发布 `127.0.0.1:18091:18091`，非 root、只读根文件系统、`cap_drop: ALL`、内存 128 MB、CPU 0.5、JSON 日志轮转、healthcheck 调用 `/health`。
5. 在 Nginx http 上下文加入 `ngy-sync-limit.conf`（定义 `ngy_sync_auth` 限流 zone），并在现有 HTTPS server block 中加入 `ngy-sync.location.conf`（`/ngy-sync/` 反代，认证接口 `limit_req` 10r/m burst 5 且请求体 64k，同步请求体 `client_max_body_size 5m`、关闭缓存），先备份原配置，`nginx -t` 通过后 reload。
6. 验证 `https://<你的域名>/ngy-sync/health`，再用 curl 走一遍注册/登录/PUT/GET/409/登出。
7. 每天定时备份，例如 host root cron（保留 14 天）：`docker exec ngy-sync /app/ngy-sync-server backup /data/backups/ngy-sync-$(date +\%F).sqlite`，目录挂载在 `./data`；也可直接运行 `deploy/backup.sh`（会修正备份目录属主为 10001）。

资源占用：服务空载约 10–30 MB 内存（容器硬限制 128 MB），CPU 空闲接近 0，建议磁盘预留 500 MB–1 GB（实际个人数据通常 <50 MB，含历史版本/备份仍很小）。

## 测试

- 前端纯逻辑测试运行 `node --test tests/unit/plugin-sync.test.mjs tests/unit/manual-quota*.test.mjs tests/unit/todo-cloud-sync*.test.mjs`（以及 `pnpm check` 的全部单测）。
- 浏览器回归：`pnpm test:regression todo-cloud-sync`、`pnpm test:regression settings.html?test=1`。
- 客户端 Rust：`cargo test --manifest-path src-tauri/Cargo.toml todo_cloud_sync`，以及全量 `cargo test --manifest-path src-tauri/Cargo.toml`、clippy。
- 服务端：`cargo test --manifest-path sync-server/Cargo.toml`、`cargo clippy --manifest-path sync-server/Cargo.toml --all-targets -- -D warnings`；CI 单独 job 并纳入聚合 `check`。
