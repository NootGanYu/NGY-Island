# ngy-sync-server

ngy-island 跨设备待办同步的自建服务端：Rust（axum）+ SQLite（WAL），单容器部署，无额外运行时或数据库。

## 本地运行与测试

```bash
cargo test --manifest-path sync-server/Cargo.toml
cargo clippy --manifest-path sync-server/Cargo.toml --all-targets -- -D warnings

NGY_SYNC_BIND=127.0.0.1:18091 \
NGY_SYNC_DB=/tmp/ngy-sync.sqlite \
NGY_SYNC_REGISTRATION_CODE=dev-invite \
cargo run --manifest-path sync-server/Cargo.toml
```

健康检查：`curl http://127.0.0.1:18091/health`。

`NGY_SYNC_REGISTRATION_CODE` 未设置时注册接口返回 403 `registration_closed`。会话令牌只以 SHA-256 存库；密码使用 Argon2id。配置项：`NGY_SYNC_BIND`、`NGY_SYNC_DB`、`NGY_SYNC_REGISTRATION_CODE`、`NGY_SYNC_SESSION_DAYS`（默认 180）。

## 部署

`deploy/` 包含：

- `compose.yml`：仅绑定 `127.0.0.1:18091`，非 root、只读根文件系统、`cap_drop: ALL`、内存 128 MB、CPU 0.5、日志轮转、healthcheck。
- `.env.example`：复制为 `.env`（`chmod 600`）并写入随机的 `NGY_SYNC_REGISTRATION_CODE`。
- `nginx/ngy-sync.location.conf`：加入现有 HTTPS server block 的 `/ngy-sync/` 反向代理片段（去掉前缀转发到 127.0.0.1:18091）；认证接口单独限流并限制请求体 64k，同步请求体上限 5m。
- `nginx/ngy-sync-limit.conf`：加入 http 上下文的 `limit_req_zone` 定义（认证接口 10 次/分钟、burst 5）。
- `backup.sh`：每天运行 `ngy-sync-server backup` 生成 SQLite 在线备份并清理 14 天前的文件；首次运行会修正 `data/backups` 属主为 10001 以匹配容器用户。

完整部署步骤、API 契约、同步模型与安全边界见 [docs/todo-sync.md](../docs/todo-sync.md)。
