# ngy-island

**ngy-island** is a cross-platform desktop Dynamic Island and productivity suite for **Windows, macOS and WeChat Mini Program**, built on top of [Fly Island 3.7.0](https://github.com/flyl1u/fly-island). On desktop, it stays at the top of your screen as a small pill and expands when needed: todos, calendar, bookkeeping, projects, live gold price, DianGuanJia push alerts, message notifications, AI tool status, music and lyrics, clipboard, file shelf, quick translation and a plugin market. Together with the companion WeChat Mini Program and self-hosted sync server, your phone and desktop stay in sync on bookkeeping, todos and projects.

- Repository: <https://github.com/NootGanYu/NGY-Island>
- Releases: <https://github.com/NootGanYu/NGY-Island/releases>
- Issues: <https://github.com/NootGanYu/NGY-Island/issues>
- Version: `1.0.1`
- 中文：[README.md](README.md)

## Features

### WeChat Mini Program and cross-device sync
- **WeChat Mini Program (`wechat-mini/`)**: native mini program with Home, Mine, Ledger, Todos and Projects pages, signing in directly with the same sync server, email and password as desktop. Includes monthly/yearly ledger calendars, income/expense filters, horizontal scrollable category chips, today/scheduled/history todos, an all-projects dashboard with item editors, local caching, offline operation queueing, foreground auto-refresh, conflict resolution and nine time-of-day local landscape backgrounds.
- **Cross-device sync**: built-in Sync plugin syncing todos, projects, bookkeeping, plugin switches and transferable preferences across Windows and macOS accounts; the mini program uses an isolated restricted session and field allowlist covering only ledger, todos and projects.
- **Self-hosted server (`sync-server/`)**: Rust (axum) + SQLite, Docker-ready single-container deployment with Argon2id password hashing, SHA-256 session tokens, three-way merge, tombstones, recovery logs, desktop revocation of mini-program access and an optional DianGuanJia SSE push channel. See [Cross-device sync](docs/todo-sync.md) and [WeChat Mini Program plan](docs/wechat-mini-plan.md).

### Bookkeeping and projects
- **Bookkeeping**: quick entry on the island, today's spending on the collapsed bar, calendar backfill and editing, monthly summaries and a yearly overview, category management, plus paginated recent records with month-day and weekday columns. Stored locally and syncable with your account.
- **Projects**: manage items per project with To do / In progress / Verify / Done states, filters, newly created items pinned first, an item detail modal, batch delete, settings management and JSON export/import.

### Todos and schedule
- To-do list, daily notes, archive history and calendar view, with scheduled todos, reminders, a focus timer and custom SVG icons.
- Historical calendar todos can be deleted directly; sync merge drops empty historical dates instead of recreating empty archives.
- On Windows, [chat todos](docs/todo-agent.md) (GoldTodo + Codex skill) let you add, query, reschedule and complete todos from a conversation.

### DianGuanJia push alerts
- Built-in native **DianGuanJia** plugin for both Windows and macOS: subscribes to the SSE push channel on `sync-server/` using your unified email session (decoupled from the cross-device sync toggle).
- Adds a dedicated **DianGuanJia** tab (Overview / Alerts), a collapsed-island summary slot, live alert popups and validated `https://` external links, isolated from the Messages tab. See [DianGuanJia push spec](docs/dianguanjia-push.md).

### Live gold price
- Built-in Gold Price plugin showing Au99.99 real-time quotes, daily change, previous close and intraday high/low.
- Price alerts with threshold and distance hints on both ends of the range bar, highlighted once reached.
- The expanded panel includes an intraday trend chart with pointer and keyboard inspection.

### Messages and AI tools
- Alerts for QQ, WeChat, QQ Mail, DingTalk / Feishu / WeCom (plugins), Telegram, Windows notification capture and WeChat message summaries.
- AI tools: session status and quota rings for Claude Code, Codex, Cursor, Kimi Code, CodeBuddy, Antigravity, Z Code, Hermes, DSH and WorkBuddy; supports **multi-account manual 7-day quota reset tracking** (compact in-island editor with auto-segmented time input), on-island approvals, waiting/completion alerts, agent sounds and reply status markers.

### Desktop tools and appearance
- Music control and synced lyrics, clipboard history, file shelf, quick translation, screenshot / scrolling screenshot / screen recording / OCR / pinned images.
- Built-in plugin market: clock and weather, laptop battery, device and wireless battery, eye care, off-work countdown, always-on-top, external storage, calendar marks, independently signed plugins and more.
- Appearance: Classic, Liquid Glass, Frosted Glass, light and dark themes; interface in Simplified Chinese, English, Spanish, Japanese and Korean.

### Plugins and updates
- Built-in native plugins and packaged plugins are managed from Settings → Plugins with search, install, enable/disable and uninstall.
- Independently signed `.ngy` packages can be installed after fingerprint verification; upgrades keep enabled state and roll back on first-handshake failure, with plugin account login. Desktop includes in-app update checks powered by GitHub Releases (`latest.json`). See [Plugin development](docs/plugins/README.md).

## Platform support

- **Windows 10/11 x64**: full desktop feature set, including QQ / WeChat / mail alerts, media control, laptop battery, screenshot and recording, always-on-top, external storage and device battery; signed installers (`.exe` / `.msi`) are available on [Releases](https://github.com/NootGanYu/NGY-Island/releases).
- **macOS**: shares the frontend bundle and Rust domain modules with Windows, supporting the non-activating floating panel, notch and multi-display, Carbon global hotkeys, clipboard, file dragging, CoreText fonts, Keychain, launch at login, Claude Code / Codex hooks, core AI session scanning, plugin host and plugin market. Windows-only capabilities are hidden or degraded through the platform capability manifest. Build from source for the current version.
- **WeChat Mini Program**: located in `wechat-mini/`, sharing the same email account with desktop via `sync-server/` for ledger, todos and projects (real-device use requires an approved HTTPS domain).

## Run from source

### Desktop (Windows / macOS)

Requires Git, Node.js, pnpm and Rust (version pinned in `rust-toolchain.toml`). Windows also needs Visual Studio C++ Build Tools and the WebView2 Runtime; macOS needs Xcode Command Line Tools.

```bash
git clone https://github.com/NootGanYu/NGY-Island.git
cd NGY-Island
pnpm install
pnpm tauri dev
```

Build a local executable:

```bash
pnpm build
pnpm tauri build --no-bundle
```

The output is `src-tauri/target/release/ngy-island.exe` on Windows or `src-tauri/target/release/ngy-island` on macOS.

### WeChat Mini Program and sync server

- **Sync server**: see [sync-server/README.md](sync-server/README.md) for local runs and container deployment via `sync-server/deploy/compose.yml`. Enable mini-program endpoints with `NGY_SYNC_MOBILE_ENABLED=true` and DianGuanJia push endpoints with `NGY_SYNC_DGJ_ENABLED=true` (both default to off).
- **WeChat Mini Program**: copy `wechat-mini/project.config.example.json` to `wechat-mini/project.config.json`, fill in your AppID, open `wechat-mini/` in WeChat DevTools, and sign in with the same HTTPS server root URL, email and password used on desktop.

### Checks

```bash
pnpm check            # types, lint, file size limits and unit tests
pnpm build            # type-check and build the frontend
pnpm test:regression  # browser regression pages
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path sync-server/Cargo.toml
cd wechat-mini && npm run typecheck && npm test
```

## Documentation

- [Documentation index](docs/README.md) · [v1.0.1 release notes](docs/releases/v1.0.1.md)
- [Architecture overview](docs/architecture/overview.md) · [Contracts](docs/architecture/contracts.md) · [Data storage](docs/architecture/data-storage.md)
- [Cross-device sync](docs/todo-sync.md) · [WeChat Mini Program plan](docs/wechat-mini-plan.md) · [Mini Program blueprint](docs/prototypes/wechat-mini/blueprint.md)
- [DianGuanJia push spec](docs/dianguanjia-push.md) · [Chat todos](docs/todo-agent.md) · [Backup and transfer](docs/config-transfer.md)
- [Plugin development](docs/plugins/README.md) · [Plugin specification v2](docs/plugins/specification.md)
- [Fork notice](FORK_NOTICE.md) · [Third-party licenses](docs/third-party-licenses.md) · [License](LICENSE)

## Data and privacy

Todos, clipboard, bookkeeping, projects and settings stay on your device by default; passwords, tokens and login sessions are stored in Windows Credential Manager or macOS Keychain. When cross-device sync, WeChat Mini Program sync or DianGuanJia push is enabled, data is exchanged only with the sync server you configure; the mini program uses an isolated restricted token and field allowlist. The app has no built-in telemetry or automatic upload.

## Upstream and license

Based on [Fly Island](https://github.com/flyl1u/fly-island) 3.7.0 by flyl1u and contributors. Upstream copyright notices and the [GNU General Public License v3.0](LICENSE) are retained; see [FORK_NOTICE.md](FORK_NOTICE.md). Thanks to the upstream project and plugin contributors.

The community group entry is under Settings → About → Community group; the new group QR code will be provided in a future version.
