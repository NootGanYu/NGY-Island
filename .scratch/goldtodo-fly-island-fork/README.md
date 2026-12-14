# 跨平台灵动岛 · 第一期交接

[规格与验收标准](spec.md) · [18 张任务票](issues/) · [交互原型](prototype/island-prototype.html) · [macOS 布局预览](prototype/macOS.png)

第一阶段验证可独立运行的空岛和插件 SDK V1。Windows 与 macOS 共享 React、TypeScript 和 Rust 插件实现，Tauri 2 宿主负责平台适配。时钟、计时器和通知用于验证插件能力，业务移植留到后续。

## 在 Mac 上继续

1. 在 GoldTodo 仓库同步本次文档提交。Finder 默认隐藏 `.scratch`，可按 `⌘⇧.` 显示隐藏目录，或在仓库根目录执行下方命令打开原型。
2. 先读 [Spec](spec.md) 和对应任务票的验收项。任务票的 **Blocked by** 列出直接前置票，状态和勾选项由实现方维护。首次交接时，01 无前置票，完成后 02、03、04 可并行。
3. 按 [15 Windows 集成验收](issues/15-windows-verification.md) 的结果确定复验基线。15 通过后再进入 16 至 18，在 Mac 上使用同版插件和真实系统接口。预览图不能代替实机证据。

```sh
open .scratch/goldtodo-fly-island-fork/prototype/island-prototype.html
```

**交接范围**　本次提交包含规格、任务票、原型、预览图和分叉说明。Windows 上的独立开发工作区有本地实现改动，未随文档提交。要接续这些改动，需另行同步该工作区的实现版本。上游基线不包含本地改动。

## 已选方案 B · 单卡聚焦

展开时只显示当前插件。使用岛内箭头或指示点切换，只有一张卡时隐藏导航。折叠摘要和悬停预览可以汇集多项信息。插件停用与来源不可用的处理见 [Spec](spec.md)。

![单卡聚焦的 Windows 布局](prototype/B.png)

在本地浏览器中打开原型，用左右方向键切换插件，底栏可切换空岛和平台外观。按 Shift 加左右方向键对照布局。对照工具仅供评审，原型中的更改只保留到页面刷新。

[空岛](prototype/empty.png) · [三案对照](prototype/island-comparison.png) · [A 双卡总览](prototype/A.png) · [B 单卡聚焦](prototype/B.png) · [C 侧栏导航](prototype/C.png)

## 任务与直接依赖

| 任务票 | 需先完成 |
| --- | --- |
| [01 独立空岛首次启动](issues/01-standalone-island.md) | 无 |
| [02 空岛定位与偏好恢复](issues/02-island-preferences.md) | 01 |
| [03 开合与透明区穿透](issues/03-window-interaction.md) | 01 |
| [04 仅加目录接入时钟卡](issues/04-first-clock.md) | 01 |
| [05 定位不兼容插件](issues/05-manifest-errors.md) | 04 |
| [06 计时器独立运行与恢复](issues/06-resident-timer.md) | 04 |
| [07 保护插件私有数据](issues/07-private-storage.md) | 06 |
| [08 按 B 方案切卡和排序](issues/08-single-card-navigation.md) | 02、06 |
| [09 切卡不打断输入](issues/09-keyboard-focus.md) | 03、08 |
| [10 时钟换源与定向操作](issues/10-source-binding.md) | 06 |
| [11 换界面并聚合多个来源](issues/11-replace-view.md) | 10 |
| [12 单插件故障与重试](issues/12-failure-recovery.md) | 10 |
| [13 在岛内处理通知](issues/13-island-notifications.md) | 08、10 |
| [14 按授权投递 Windows 通知](issues/14-windows-notifications.md) | 13 |
| [15 Windows 集成验收](issues/15-windows-verification.md) | 05、07、09、11、12、14 |
| [16 Mac 空岛与原生窗口适配](issues/16-mac-island.md) | 15 |
| [17 Mac 真实通知投递](issues/17-mac-notifications.md) | 16 |
| [18 Mac 复验与双端对照](issues/18-mac-verification.md) | 17 |

## 分叉资料

独立应用的本地分叉基于 [Fly Island v3.7.0 · a6ed07ee](https://github.com/flyl1u/fly-island/tree/a6ed07ee7917e33b94d4fd8988adf98b96e15268)。[分叉说明](fork-reference/FORK_NOTICE.md) 与 [GPL-3.0 文本](fork-reference/LICENSE) 来自该独立应用工作区。Mac 窗口行为参考 [CodeIsland](https://github.com/wxtsky/CodeIsland)。
