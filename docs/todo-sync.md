# 跨设备待办同步

ngy-island 的内置待办同步：登录同一个自建账号后，Windows 与 macOS 之间同步**今日待办、每日笔记、计划待办、归档历史**。设置 → 待办 → 「跨设备同步」中选择服务器并登录；默认服务地址为 `https://fbkjsj.cn/ngy-sync`，也可以改为自己的同步服务。

不同步：应用设置、快捷键、番茄钟进行中状态与计时器、active ids、待办保存目录、插件设置。应用不提供端到端加密：服务端数据库与备份里的待办和笔记是明文（HTTPS 只保护传输），请使用独立密码。

## 账号与会话

- 多账号：邮箱 + 密码注册/登录；注册需要服务端环境变量 `NGY_SYNC_REGISTRATION_CODE` 提供的邀请码，未配置时服务端关闭注册。
- 密码使用 Argon2id（生产参数 m=19 MiB、t=2、p=1）哈希后存入服务端 SQLite；服务端不保存明文密码。
- 登录成功后服务端返回 32 字节随机 Bearer token，只在数据库保存 SHA-256；令牌默认 180 天过期，退出登录会删除会话。
- 客户端只把 session JSON（服务器地址、邮箱、用户 ID、令牌）保存在系统凭据库：服务 `com.ngyisland.shell.dev.todo-sync`，账户 `session`。密码与邀请码不落盘。
- 同步关闭时，应用启动和打开设置都不会主动读取同步凭据。要找回之前登录的账号，点击「读取账号」，确认后自行开启同步。
- 同步开启时，macOS 在后台静默读取一次钥匙串。若需要授权，同步暂停，打开「设置 → 待办 → 跨设备同步」并点击「授权并恢复」即可请求系统授权。拒绝后本次运行不会自动重试。
- 主窗口和设置窗口共用 Rust 进程内的会话，轮询和推送会复用它。退出登录、会话失效或应用退出时清除缓存。
- 退出登录会停止同步、删除系统凭据库会话、清理本机同步 baseline/pending，并关闭同步开关。注销时先删除本地会话、再在后台尽力通知服务端，离线也能立即退出；关闭开关或切换账号会取消在途同步且不写入结果。

## 同步模型

服务端把每个用户的数据当作一个不透明 JSON 文档，带单调递增的 `revision`。客户端使用 schema v1（`src/features/todo-sync/types.ts`）：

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
| `fly-island-todo-sync` | `"true"` 才开启同步，默认关闭；设置修改通过 DOM 事件 `fly-island-todo-sync-changed` 与跨窗口 `storage` 事件同步 |
| `fly-island-todo-sync-state` | `{ status: "idle" \| "syncing" \| "error", lastSyncedAt, errorCode, conflicted? }`；事件 `fly-island-todo-sync-state-changed` |
| `fly-island-todo-sync-baseline` | `{ accountKey, revision, snapshot }`，按 `serverUrl#userId` 隔离 |
| `fly-island-todo-sync-pending` | 应用远端快照前的恢复日志；启动时先幂等重放再同步 |
| `fly-island-todo-sync-future` | 晚于本机今天的远端日期文档 |
| `fly-island-todo-sync-tombstones` | 本机显式记录的计划待办墓碑 id 数组（到期迁移与删除） |
| `fly-island-todo-sync-request` | 设置窗口写入的立即同步请求 nonce（事件 `fly-island-todo-sync-requested`） |
| `fly-island-todo-sync-session` | 登录态变化信号 nonce（事件 `fly-island-todo-sync-session-changed`） |
| 系统凭据 `com.ngyisland.shell.dev.todo-sync` / `session` | 登录会话 JSON，仅 Rust 侧读取；前端只拿 `{ serverUrl, email, userId }` |

配额写失败会返回 `todo-sync:storage` 并停止应用/保存，不会静默丢数据：远端应用失败时保留 pending 恢复日志且不推进 baseline，下次同步先重放。

## Tauri 命令

前端封装在 `src/features/todo-sync/api.ts`，Rust 实现在 `src-tauri/src/system/todo_cloud_sync/`：

- `todo_sync_status({ interactive?: boolean })`（默认静默） → `{ serverUrl, email, userId } | null`
- `todo_sync_register({ serverUrl, email, password, inviteCode })` / `todo_sync_login({ serverUrl, email, password })` → 会话信息并保存到系统凭据库
- `todo_sync_logout()` → 尽力调用服务端登出并删除本地会话
- `todo_sync_fetch({ sinceRevision })` → `{ changed, revision, updatedAt, data? }`（304 映射为 `changed: false`）
- `todo_sync_push({ baseRevision, data })` → `{ status: "saved", revision, updatedAt } | { status: "conflict", revision, updatedAt, data }`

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
- 环境变量：`NGY_SYNC_BIND`（默认 `127.0.0.1:18091`，容器内 `0.0.0.0:18091`）、`NGY_SYNC_DB`（默认 `/data/ngy-sync.sqlite`）、`NGY_SYNC_REGISTRATION_CODE`（缺省关闭注册）、`NGY_SYNC_SESSION_DAYS`（默认 180，1–3650）。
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

- 前端纯逻辑：`node --test tests/unit/todo-cloud-sync.test.mjs`（以及 `pnpm check` 的全部单测）。
- 浏览器回归：`pnpm test:regression todo-cloud-sync`、`pnpm test:regression settings.html?test=1`。
- 客户端 Rust：`cargo test --manifest-path src-tauri/Cargo.toml todo_cloud_sync`，以及全量 `cargo test --manifest-path src-tauri/Cargo.toml`、clippy。
- 服务端：`cargo test --manifest-path sync-server/Cargo.toml`、`cargo clippy --manifest-path sync-server/Cargo.toml --all-targets -- -D warnings`；CI 单独 job 并纳入聚合 `check`。

## 后续演进（未实现）

当前同步仍是面向待办的独立内置功能。后续计划将其演进为可安装的**同步插件**：通过统一数据契约同步整个应用的数据（设置、插件状态与非秘密插件配置、内置模块数据等），并自动适配后来安装、符合插件规范的第三方插件数据，同时保持对现有待办同步数据与自建服务器的兼容。路线与验收方向见 issue [#7](https://github.com/NootGanYu/NGY-Island/issues/7)。
