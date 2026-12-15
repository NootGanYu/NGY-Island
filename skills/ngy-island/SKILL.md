---
name: ngy-island
description: 在 Windows 的 ngy-island 灵动岛记录、查询、改期、完成个人待办和定时提醒。用户说“帮我记个待办”“把刚才几件事记下来”“明天九点提醒我”“今天还有哪些没做”“把那条标成完成”等时使用，支持从当前聊天提取用户明确要求记录的事项。排除代码中的 TODO、助手自己的执行步骤和用户指定的其他任务系统。
---

# ngy-island 待办

在当前聊天中完成用户要求的增删改查，然后继续原任务。只记录用户想保留的个人任务。提取简短可执行的标题，必要时用 `--project` 标出项目。不要把整段聊天、密钥或敏感内容写进任务。

使用此技能目录下的 `scripts/todo.ps1`，可从任意项目用 PowerShell 运行。默认安装路径示意如下。自定义 CODEX_HOME 时按实际技能路径替换。

```powershell
$todo = Join-Path $HOME '.agents\skills\ngy-island\scripts\todo.ps1'
& $todo context
$key = [guid]::NewGuid().ToString()
& $todo add '验证金价到价提醒' --project 'ngy-island' --date tomorrow --remind 'tomorrow 09:00' --idempotency-key $key
& $todo list
& $todo list --query '金价'
& $todo today
& $todo show '任务ID'
& $todo edit '任务ID' --date tomorrow --remind 'tomorrow 10:00' --expect 1
& $todo done '任务ID' --expect 2
& $todo reopen '任务ID'
```

- 操作前用 `context` 核对本机日期、时区和上次小岛同步状态。无日期默认今天。提醒要同时指定计划日和 `--remind`，以本机时间为准。只有日期时不要自设提醒时间。改期同时调整已有提醒，清除提醒用 `--clear-remind`。
- 每项用独立的新 UUID 作为 `--idempotency-key`，同一操作重试沿用同一值，避免重复。多项逐条执行。命令参数作为数据传递，不拼接或执行用户提供的命令。
- 修改前先查询，按返回的 id 和 version 操作。多个候选无法判断时再询问。用户明确要求移除时用 `cancel`，可用 `reopen` 恢复。
- 按 JSON 返回结果简短确认，出错不能报成功。小岛关闭或待办停用期间仍能写入，启动新版并启用待办后显示。定时提醒需要小岛在运行且打开待办的定时提醒开关。若 `island.reminders` 不为 true，要说明此限制。不要声称已在界面显示或已响铃，除非实际验证过。
- 用户只想讨论方案、编写待办功能或测试代码时，不要创建真实待办。
