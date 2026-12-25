# ngy-island

**ngy-island** 是一款面向 **Windows、macOS 与微信小程序** 的跨端桌面灵动岛与效率工具，基于 [Fly Island 3.7.0](https://github.com/flyl1u/fly-island) 演进而来。桌面端常驻屏幕顶部，收起时只占一条小胶囊，需要时展开：待办、日历、记账、项目、实时金价、店管家推送、消息提醒、AI 工具状态、音乐歌词、剪贴板、文件中转、快捷翻译与插件市场都在这里；配套微信小程序与自建同步服务端，让手机与电脑随时同步账单、待办和项目。

- 仓库：<https://github.com/NootGanYu/NGY-Island>
- 下载发布：<https://github.com/NootGanYu/NGY-Island/releases>
- 问题反馈：<https://github.com/NootGanYu/NGY-Island/issues>
- 版本：`1.0.1`
- English：[README.en.md](README.en.md)

## 功能概览

### 微信小程序与跨设备同步
- **微信小程序（`wechat-mini/`）**：原生微信小程序，包含首页、我的、账单、待办、项目页面，支持与桌面端使用同一同步服务及邮箱密码直接登录。提供月历/年历账单、收支筛选、分类单行横滑、今日/已安排/历史待办、全项目看板与事项编辑，支持本地缓存、离线操作排队、前台自动刷新、冲突处理，并按设备时间轮播早、中、晚九幅本地风景。
- **跨设备同步**：内置「跨设备同步」插件，同一账号在 Windows、macOS 间同步待办、项目、记账、插件开关与可迁移偏好；小程序使用独立受限会话与字段白名单，仅同步账单、待办和项目。
- **自建服务端（`sync-server/`）**：基于 Rust（axum）+ SQLite，支持 Docker 单容器部署；提供 Argon2id 密码哈希、SHA-256 会话令牌、三方合并、删除墓碑、恢复日志、桌面端撤销小程序授权，以及可选的店管家 SSE 推送通道。详见 [跨设备同步插件](docs/todo-sync.md) 与 [微信小程序开发计划](docs/wechat-mini-plan.md)。

### 记账与项目
- **记账**：岛内单行录入、收起岛今日支出、月历补记与编辑、月度汇总与年度总览、分类管理；最近记录支持滚动分页及月-日、星期列展示，数据保存在本机并可随账号同步。
- **项目**：按项目管理事项，支持待办 / 进行中 / 验证 / 已完成四态切换、筛选、新增事项置顶、事项详情弹窗、批量删除、设置页管理与 JSON 导出导入。

### 待办与日程
- 待办列表、每日笔记、归档历史与日历视图，支持计划待办、提醒、番茄钟与自定义 SVG 图标。
- 日历历史待办可直接删除；删除后同步合并会丢弃空历史日期，不再重建空归档。
- Windows 上可通过 [聊天待办](docs/todo-agent.md)（GoldTodo + Codex 技能）在对话中记录、查询、改期和完成待办。

### 店管家推送
- 双端内置原生插件「店管家」：订阅自建 `sync-server/` 的 SSE 推送通道，复用统一邮箱会话（与跨设备同步开关解耦）。
- 提供独立顶栏「店管家」页签（概览 / 提醒）、折叠岛短摘要位、实时预览弹条与严格校验的 `https://` 外链打开；数据与「消息」页隔离。详见 [店管家推送插件 Spec](docs/dianguanjia-push.md)。

### 实时金价
- 内置「实时金价」插件：展示沪金 Au99.99 实时价格、涨跌幅、昨收与日内高低。
- 支持到价提醒，区间条两端显示预警阈值与距当前价的差价，已触发时高亮。
- 展开页提供当日分时走势图，支持鼠标与键盘查看任意分钟的价格。

### 消息与 AI 工具
- 消息提醒：QQ、微信、QQ 邮箱、钉钉 / 飞书 / 企业微信（插件）、Telegram、Windows 通知捕获与微信消息摘要。
- AI 工具：Claude Code、Codex、Cursor、Kimi Code、CodeBuddy、Antigravity、Z Code、Hermes、DSH、WorkBuddy 等会话状态与额度环；支持**多账号手动登记 7 天额度重置时间**（灵动岛内直弹紧凑表单并支持时间自动分格手输）、岛上审批、等待/完成提醒、Agent 音效与回复状态标记。

### 桌面工具与外观
- 音乐控制与同步歌词、剪贴板历史、文件中转站、快捷翻译、截图 / 长截图 / 录屏 / OCR / 贴图。
- 内置插件市场：时间与天气、笔记本电池、设备与无线设备电量、护眼提醒、下班倒计时、窗口置顶、外部存储、日历标记、独立签名插件等。
- 外观支持经典、液态玻璃、磨砂玻璃与浅色/深色主题，界面支持简体中文、English、Español、日本語、한국어。

### 插件与更新
- 内置原生插件与独立打包插件均由插件市场管理；可在「设置 → 插件」搜索、安装、启停或卸载。
- 支持安装独立签名的 `.ngy` 插件包，校验发布者指纹，升级保留启停状态并支持首次握手失败回滚与插件账号登录；桌面端内置基于 GitHub Releases 的应用内更新检查（`latest.json`）。详见 [插件开发入口](docs/plugins/README.md)。

## 平台支持

- **Windows 10/11 x64**：完整桌面功能，包括 QQ / 微信 / 邮箱消息、媒体控制、笔记本电池、截图与录屏、窗口置顶、外部存储、设备电量等；[Releases](https://github.com/NootGanYu/NGY-Island/releases) 提供签名安装包（`.exe` / `.msi`）。
- **macOS**：与 Windows 共用前端包与 Rust 领域模块，支持非激活悬浮岛、刘海与多屏、Carbon 全局热键、剪贴板、文件拖出、CoreText 字体、Keychain、登录自启、Claude Code / Codex 钩子、核心 AI 会话扫描、插件宿主与插件市场；Windows 独占能力通过平台能力清单隐藏或降级。当前版本可从源码构建运行。
- **微信小程序**：位于 `wechat-mini/`，配合 `sync-server/` 与桌面端共用同一邮箱账号，覆盖账单、待办与项目三个核心模块（真机使用需配置已备案的 HTTPS 合法域名）。

## 从源码运行

### 桌面端（Windows / macOS）

需要 Git、Node.js、pnpm、Rust（版本见 `rust-toolchain.toml`）；Windows 还需要 Visual Studio C++ 构建工具与 WebView2 Runtime，macOS 需要 Xcode Command Line Tools。

```bash
git clone https://github.com/NootGanYu/NGY-Island.git
cd NGY-Island
pnpm install
pnpm tauri dev
```

构建本地可执行文件：

```bash
pnpm build
pnpm tauri build --no-bundle
```

产物位于 `src-tauri/target/release/ngy-island.exe`（Windows）或 `src-tauri/target/release/ngy-island`（macOS）。

### 微信小程序与同步服务端

- **同步服务端**：详见 [sync-server/README.md](sync-server/README.md)，支持本地运行或 `sync-server/deploy/compose.yml` 容器部署。小程序接口通过环境变量 `NGY_SYNC_MOBILE_ENABLED=true` 启用（默认关闭），店管家推送通过 `NGY_SYNC_DGJ_ENABLED=true` 启用（默认关闭）。
- **微信小程序**：将 `wechat-mini/project.config.example.json` 复制为 `wechat-mini/project.config.json` 并填入 AppID，使用微信开发者工具导入 `wechat-mini/` 目录，填写与桌面端一致的 HTTPS 服务根地址、邮箱和密码即可登录。

### 常用检查

```bash
pnpm check            # 类型检查、lint、文件行数检查与单元测试
pnpm build            # 前端类型检查并构建
pnpm test:regression  # 浏览器回归页
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path sync-server/Cargo.toml
cd wechat-mini && npm run typecheck && npm test
```

## 文档

- [文档索引](docs/README.md) · [v1.0.1 发布说明](docs/releases/v1.0.1.md)
- [架构总览](docs/architecture/overview.md) · [对外契约](docs/architecture/contracts.md) · [数据存放位置](docs/architecture/data-storage.md)
- [跨设备同步插件](docs/todo-sync.md) · [微信小程序开发计划](docs/wechat-mini-plan.md) · [小程序交互蓝图](docs/prototypes/wechat-mini/blueprint.md)
- [店管家推送插件 Spec](docs/dianguanjia-push.md) · [聊天待办](docs/todo-agent.md) · [配置备份与迁移](docs/config-transfer.md)
- [插件开发入口](docs/plugins/README.md) · [插件规范 v2](docs/plugins/specification.md)
- [分支说明](FORK_NOTICE.md) · [第三方许可](docs/third-party-licenses.md) · [开源许可](LICENSE)

## 数据与隐私

待办、剪贴板、记账、项目与设置默认只保存在本机；密码、令牌和登录会话保存在 Windows 凭据管理器或 macOS Keychain。开启跨设备同步、微信小程序同步或店管家推送后，相关数据仅在你自己填写的同步服务器与客户端之间传输；小程序使用独立受限令牌与字段白名单。应用不内置遥测或自动上传。

## 上游与许可

本项目基于 [Fly Island](https://github.com/flyl1u/fly-island) 3.7.0（作者 flyl1u 及贡献者），保留上游版权声明与 [GNU General Public License v3.0](LICENSE) 许可，详见 [分支说明](FORK_NOTICE.md)。感谢上游及插件贡献者。

用户交流群入口位于应用内「设置 → 关于 → 用户交流群」，群二维码更新后会随版本提供。
