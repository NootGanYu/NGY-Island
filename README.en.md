# ngy-island

**ngy-island** is a Windows and macOS desktop Dynamic Island built on top of [Fly Island 3.7.0](https://github.com/flyl1u/fly-island). It stays at the top of your screen as a small pill and expands when needed: todos, calendar, bookkeeping, projects, live gold price, message alerts, AI tool status, music and lyrics, clipboard, file shelf, quick translation and a plugin market.

- Repository: <https://github.com/NootGanYu/NGY-Island>
- Issues: <https://github.com/NootGanYu/NGY-Island/issues>
- Version: `3.7.0`
- 中文：[README.md](README.md)

## Features

### Todos and schedule
- To-do list, daily notes, archive history and calendar view, with scheduled todos, reminders, a focus timer and custom SVG icons.
- Historical calendar todos can be deleted directly; sync merge drops empty historical dates instead of recreating empty archives.
- On Windows, [chat todos](docs/todo-agent.md) (GoldTodo + Codex skill) let you add, query, reschedule and complete todos from a conversation.

### Live gold price
- Built-in Gold Price plugin showing Au99.99 real-time quotes, daily change, previous close and intraday high/low.
- Price alerts with threshold and distance hints on both ends of the range bar, highlighted once reached.
- The expanded panel includes an intraday trend chart with pointer and keyboard inspection.

### Bookkeeping and projects
- **Bookkeeping**: quick entry on the island, today's spending on the collapsed bar, calendar backfill and editing, category management and monthly summaries, stored locally and syncable with your account.
- **Projects**: manage items per project with To do / In progress / Verify / Done states, filters, batch delete, settings management and JSON export/import.

### Cross-device sync
- Built-in Sync plugin: sync todos, projects, bookkeeping, plugin switches and transferable preferences across devices signed in to the same account.
- Includes the self-hosted `sync-server/` (axum + SQLite, Docker-ready) with account registration/login, snapshot merge, tombstones and recovery logs. See [Cross-device sync](docs/todo-sync.md).

### Messages and AI tools
- Alerts for QQ, WeChat, QQ Mail, DingTalk / Feishu / WeCom (plugins), Telegram, Windows notification capture and WeChat message summaries.
- AI tools: session status and quota rings for Claude Code, Codex, Cursor, Kimi Code, CodeBuddy, Antigravity, Z Code, Hermes, DSH and WorkBuddy, with on-island approvals, waiting/completion alerts, agent sounds and reply status markers.

### Desktop tools
- Music control and synced lyrics, clipboard history, file shelf, quick translation, screenshot / scrolling screenshot / screen recording / OCR / pinned images.
- Built-in plugin market: clock and weather, laptop battery, device and wireless battery, eye care, off-work countdown, always-on-top, external storage, calendar marks, independently signed plugins and more.
- Appearance: Classic, Liquid Glass, Frosted Glass, light and dark themes; interface in Simplified Chinese, English, Spanish, Japanese and Korean.

### Plugins
- Built-in native plugins and packaged plugins are managed from Settings → Plugins.
- Independently signed `.ngy` packages can be installed after fingerprint verification; upgrades keep enabled state and roll back on first-handshake failure, with plugin account login. See [Plugin development](docs/plugins/README.md).

## Platform support

- **Windows 10/11 x64**: full feature set, including QQ / WeChat / mail alerts, media control, laptop battery, screenshot and recording, always-on-top, external storage and device battery.
- **macOS (phase 1)**: shares the frontend bundle and Rust domain modules with Windows, supporting the non-activating floating panel, notch and multi-display, Carbon global hotkeys, clipboard, file dragging, CoreText fonts, Keychain, launch at login, Claude Code / Codex hooks, core AI session scanning, plugin host and plugin market. Windows-only capabilities are hidden or degraded on macOS through the platform capability manifest.

## Run from source

Requires Git, Node.js, pnpm and Rust (version pinned in `rust-toolchain.toml`). Windows also needs Visual Studio C++ Build Tools and the WebView2 Runtime; macOS needs Xcode Command Line Tools.

```powershell
git clone https://github.com/NootGanYu/NGY-Island.git
cd NGY-Island
pnpm install
pnpm tauri dev
```

Build a local executable:

```powershell
pnpm build
pnpm tauri build --no-bundle
```

The output is `src-tauri/target/release/ngy-island.exe` on Windows or `src-tauri/target/release/ngy-island` on macOS.

### Checks

```powershell
pnpm check            # types, lint, file size limits and unit tests
pnpm build            # type-check and build the frontend
pnpm test:regression  # browser regression pages
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path sync-server/Cargo.toml
```

## Documentation

- [Documentation index](docs/README.md)
- [Architecture overview](docs/architecture/overview.md) · [Contracts](docs/architecture/contracts.md) · [Data storage](docs/architecture/data-storage.md)
- [Chat todos](docs/todo-agent.md) · [Cross-device sync](docs/todo-sync.md) · [Backup and transfer](docs/config-transfer.md)
- [Plugin development](docs/plugins/README.md) · [Plugin specification v2](docs/plugins/specification.md)
- [Fork notice](FORK_NOTICE.md) · [Third-party licenses](docs/third-party-licenses.md) · [License](LICENSE)

## Data and privacy

Todos, clipboard, bookkeeping, projects and settings stay on your device by default; passwords, tokens and login sessions are stored in Windows Credential Manager or macOS Keychain. When cross-device sync is enabled, data is sent only to the sync server you configure. The app has no built-in telemetry or automatic upload.

## Upstream and license

Based on [Fly Island](https://github.com/flyl1u/fly-island) 3.7.0 by flyl1u and contributors. Upstream copyright notices and the [GNU General Public License v3.0](LICENSE) are retained; see [FORK_NOTICE.md](FORK_NOTICE.md). Thanks to the upstream project and plugin contributors.

The community group entry is under Settings → About → Community group; the new group QR code will be provided in a future version.
