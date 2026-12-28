# 文档索引

仓库的专题文档按主题放在 `docs/` 下；架构约定、设计、插件规范和历史档案各在对应子目录。本文是文档入口，持续补充。

## 架构与契约

- [架构总览](architecture/overview.md)：运行时结构、模块职责与双端适配。
- [对外契约](architecture/contracts.md)：localStorage key、事件、命令、协议与文件格式。
- [数据存放位置](architecture/data-storage.md)：每类数据的位置与负责模块。
- [插件架构](architecture/plugins.md)：插件宿主与独立插件运行时。

## 功能专题

- [店管家推送插件 Spec](dianguanjia-push.md)：内置原生插件「店管家」的上下游推送契约、双段链路（内网 HTTP + 公网 HTTPS SSE）、服务端表与接口、桌面端接入及验收清单。
- [跨设备同步插件](todo-sync.md)：账号、快照模型与三方合并、客户端/服务端协议、自部署与安全边界。
- [ngy-island Android 工程](../mobile/README.md)与[四端验收单](../mobile/ACCEPTANCE.md)，涵盖自建服务联调、提醒、离线、升级与验收证据。
- [微信小程序一期开发计划](wechat-mini-plan.md)，列出小程序、灵动岛同步插件与京东云服务端的改动、联调顺序和验收用例。
- [配置备份与迁移](config-transfer.md)：配置导出/导入范围、恢复与回滚。
- [待办倒计时](todo-timer.md)：计时状态与提醒。
- [自定义待办图标 SVG](todo-icon-svg.md)：SVG 校验与渲染。
- [在 Codex 聊天里管理待办](todo-agent.md)：Windows 聊天待办桥接。
- [AI 工具接入与状态钩子](agent-status-hooks.md)：Claude Code / Codex 等接入。
- [多语言界面](i18n.md)：五语文案与校验规则。
- [应用内更新](updater.md)：更新流程与发布前门槛。
- [文件中转](file-shelf.md)：文件路径列表与拖出。
- [日历标记](holidays.md) · [邮箱接入](mail.md) · [原生歌词源](lyrics-sources.md) · [DeepSeek Harness](deepseek-harness.md)
- [QQ 消息接入与兼容](qq-notification-compatibility.md) · [微信提醒接入与兼容](wechat-reminder-compatibility.md)
- [第三方许可](third-party-licenses.md)

## 插件开发

- [插件开发入口](plugins/README.md)
- [插件规范 v2](plugins/specification.md)、[API 1 协议](plugins/api.md)、[快速开始](plugins/quickstart.md)、[视觉设计](plugins/design.md)、[贡献流程](plugins/contributing.md)
- 功能插件：[Antigravity](plugins/antigravity.md)、[CodeBuddy](plugins/codebuddy.md)、[MiniMax Code](plugins/minimax.md)、[时间与天气](plugins/clock-weather.md)、[截图与 OCR](plugins/screenshot.md)、[护眼提醒](plugins/eye-care.md)、[无线设备电量](plugins/wireless-battery.md)

## 设计、排查与档案

- [微信小程序交互原型](prototypes/wechat-mini/index.html)与[交互蓝图](prototypes/wechat-mini/blueprint.md)，可离线体验首页、我的及账单、待办、项目三个子菜单。
- [店管家插件交互原型](prototypes/dianguanjia/index.html)与[交互蓝图](prototypes/dianguanjia/blueprint.md)，可离线体验折叠态短摘要、预览弹条、展开态「店管家」页签（概览 / 提醒）及设置页。
- [设计约定](../DESIGN.md) 与 `docs/design/` 下各区域设计文档。
- `docs/investigations/`：专项排查记录与手册。
- [历史档案](archive/README.md)：旧方案与已归档资料。
- `docs/releases/`：版本发布说明（v3 起）。
