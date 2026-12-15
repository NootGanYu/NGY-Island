# 在 Codex 聊天里管理小岛待办（Windows x64）

在一次正常对话里可以说「把刚才说的回归测试记成待办」「明天上午 9 点提醒我准备周会材料」「今天还有哪些没做」「把准备周会材料推到后天上午 10 点」。需要明确指定入口时，输入 $ngy-island 加上请求。只提到代码里的 TODO 不会被当成个人任务。

- 没指定日期时记入今天。未来日期显示在「以后」和日历，到期进入今天。聊天和手工录入共用现有的待办列表、勾选、排序和跨日设置。
- 小岛退出或待办关闭时，聊天写入仍可用。重启小岛并开启待办后同步。到点提示需要小岛运行并在「设置 → 待办」开启计划待办提醒。只指定日期不会自动设置响铃时间。提醒开关由用户管理。
- 首次连接会把当前及以后列表写入本机专属任务库，包括手工录入的任务。不会读取独立 GoldTodo 应用的数据库，不导入历史归档、每日笔记、更新提示或聊天全文。超过 500 个字符的标题保留在小岛。重复任务和附件未接入。项目与备注在聊天侧管理。
- 用户明确要求添加才写入。修改前查询 ID 与版本，重试添加沿用同一个幂等键。删除按取消处理，可以在聊天中要求恢复。

## 安装 Windows 开发包

解压整个 ZIP。在解压目录运行下列 PowerShell 命令。只在本机首次安装或升级工具时需要这一步。

~~~powershell
& .\todo-tools\install.ps1
& .\ngy-island.exe
~~~

脚本将工具复制到当前用户的 %LOCALAPPDATA%\com.ngyisland.shell.dev\todo-bridge，将技能复制到 %USERPROFILE%\.agents\skills\ngy-island。已自定义 CODEX_HOME 时使用其下的 skills\ngy-island。无需全局安装 Node 或启动服务。更新工具时保留 island.sqlite。Codex 尚未发现新技能时，打开新会话再试。

## 验证与构建

先在同级 GoldTodo 仓库安装锁文件指定的依赖。开发时使用 Windows x64 Node 24，可通过 GOLDTODO_SOURCE 指向另一份 GoldTodo 检出。已验证 GoldTodo 0.10.3（798665cee85cd1da6fe91174c9774e782f3252b2）。在本仓库根目录运行下列命令。

~~~powershell
node scripts/todo-bridge/build.mjs
node --test scripts/todo-bridge/test.mjs tests/unit/agent-todos.test.mjs
pnpm tauri build --no-bundle
~~~

工具输出到 src-tauri/target/todo-tools，打包时保留整个目录与授权文件，只分发构建目录里的工具。集成测试会新建独立临时库，覆盖手工任务导入、重复请求、同名任务、版本冲突、改期、提醒、完成、取消与恢复。可通过技能目录里的 scripts/todo.ps1 context 检查本机时区、日期及上次成功交换数据的时间和提醒开关。该时间记录上次同步，无法证明小岛当前在线。

## 停用与恢复

关闭待办开关会暂停交换。若要彻底停用聊天入口，退出小岛，把技能目录和上述 todo-bridge 目录移到备份位置。保留整个工具目录以一并保留数据库、SQLite 日志和项目备注。小岛原有列表仍可独立使用。请勿把数据库、任务内容或本机配置打入分发包。
