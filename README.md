# ngy-island

**ngy-island** 是一款 Windows 与 macOS 双端桌面灵动岛，基于 [Fly Island 3.7.0](https://github.com/flyl1u/fly-island) 演进而来。它常驻屏幕顶部，收起时只占一条小胶囊，需要时展开：待办、日历、记账、项目、实时金价、消息提醒、AI 工具状态、音乐歌词、剪贴板、文件中转、快捷翻译与插件市场都在这里。

- 仓库：<https://github.com/NootGanYu/NGY-Island>
- 问题反馈：<https://github.com/NootGanYu/NGY-Island/issues>
- 版本：`3.7.0`
- English：[README.en.md](README.en.md)

## 功能概览

### 待办与日程
- 待办列表、每日笔记、归档历史与日历视图，支持计划待办、提醒、番茄钟与自定义 SVG 图标。
- 日历历史待办可直接删除；删除后同步合并会丢弃空历史日期，不再重建空归档。
- Windows 上可通过 [聊天待办](docs/todo-agent.md)（GoldTodo + Codex 技能）在对话中记录、查询、改期和完成待办。

### 实时金价
- 内置「实时金价」插件：展示沪金 Au99.99 实时价格、涨跌幅、昨收与日内高低。
- 支持到价提醒，区间条两端显示预警阈值与距当前价的差价，已触发时高亮。
- 展开页提供当日分时走势图，支持鼠标与键盘查看任意分钟的价格。

### 记账与项目
- **记账**：岛内单行录入、收起岛今日支出、日历补记与编辑、分类管理、按月统计，数据保存在本机并可随账号同步。
- **项目**：按项目管理事项，支持待办 / 进行中 / 验证 / 已完成四态切换、筛选、批量删除、设置页管理与 JSON 导出导入。

### 跨设备同步
- 内置「跨设备同步」插件：同一账号在不同设备间同步待办、项目、记账、插件开关与可迁移偏好。
- 附带自建服务端 `sync-server/`（axum + SQLite，支持 Docker 部署），提供账号注册/登录、快照合并、删除墓碑与恢复日志。详见 [跨设备同步插件](docs/todo-sync.md)。

### 消息与 AI 工具
- 消息提醒：QQ、微信、QQ 邮箱、钉钉 / 飞书 / 企业微信（插件）、Telegram、Windows 通知捕获与微信消息摘要。
- AI 工具：Claude Code、Codex、Cursor、Kimi Code、CodeBuddy、Antigravity、Z Code、Hermes、DSH、WorkBuddy 等会话状态与额度环，支持在岛上审批、等待/完成提醒、Agent 音效与回复状态标记。

### 桌面工具
- 音乐控制与同步歌词、剪贴板历史、文件中转站、快捷翻译、截图 / 长截图 / 录屏 / OCR / 贴图。
- 内置插件市场：时间与天气、笔记本电池、设备与无线设备电量、护眼提醒、下班倒计时、窗口置顶、外部存储、日历标记、独立签名插件等。
- 外观支持经典、液态玻璃、磨砂玻璃与浅色/深色主题，界面支持简体中文、English、Español、日本語、한국어。

### 插件
- 内置原生插件与独立打包插件均由插件市场管理；可在「设置 → 插件」安装、启停或卸载。
- 支持安装独立签名的 `.ngy` 插件包，校验发布者指纹，升级保留启停状态并支持首次握手失败回滚与插件账号登录。详见 [插件开发入口](docs/plugins/README.md)。

## 平台支持

- **Windows 10/11 x64**：完整功能，包括 QQ / 微信 / 邮箱消息、媒体控制、笔记本电池、截图与录屏、窗口置顶、外部存储、设备电量等。
- **macOS（一期）**：与 Windows 共用前端包与 Rust 领域模块，支持非激活悬浮岛、刘海与多屏、Carbon 全局热键、剪贴板、文件拖出、CoreText 字体、Keychain、登录自启、Claude Code / Codex 钩子、核心 AI 会话扫描、插件宿主与插件市场；Windows 独占能力在 macOS 通过平台能力清单隐藏或降级。

## 从源码运行

需要 Git、Node.js、pnpm、Rust（版本见 `rust-toolchain.toml`）；Windows 还需要 Visual Studio C++ 构建工具与 WebView2 Runtime，macOS 需要 Xcode Command Line Tools。

```powershell
git clone https://github.com/NootGanYu/NGY-Island.git
cd NGY-Island
pnpm install
pnpm tauri dev
```

构建本地可执行文件：

```powershell
pnpm build
pnpm tauri build --no-bundle
```

产物位于 `src-tauri/target/release/ngy-island.exe`（Windows）或 `src-tauri/target/release/ngy-island`（macOS）。

### 常用检查

```powershell
pnpm check            # 类型检查、lint、文件行数检查与单元测试
pnpm build            # 前端类型检查并构建
pnpm test:regression  # 浏览器回归页
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path sync-server/Cargo.toml
```

## 文档

- [文档索引](docs/README.md)
- [架构总览](docs/architecture/overview.md) · [对外契约](docs/architecture/contracts.md) · [数据存放位置](docs/architecture/data-storage.md)
- [聊天待办](docs/todo-agent.md) · [跨设备同步插件](docs/todo-sync.md) · [配置备份与迁移](docs/config-transfer.md)
- [插件开发入口](docs/plugins/README.md) · [插件规范 v2](docs/plugins/specification.md)
- [分支说明](FORK_NOTICE.md) · [第三方许可](docs/third-party-licenses.md) · [开源许可](LICENSE)

## 数据与隐私

待办、剪贴板、记账、项目与设置默认只保存在本机；密码、令牌和登录会话保存在 Windows 凭据管理器或 macOS Keychain。开启跨设备同步后，数据仅发送到你自己填写的同步服务器。应用不内置遥测或自动上传。

## 上游与许可

本项目基于 [Fly Island](https://github.com/flyl1u/fly-island) 3.7.0（作者 flyl1u 及贡献者），保留上游版权声明与 [GNU General Public License v3.0](LICENSE) 许可，详见 [分支说明](FORK_NOTICE.md)。感谢上游及插件贡献者。

用户交流群入口位于应用内「设置 → 关于 → 用户交流群」，群二维码更新后会随版本提供。
