# ngy-island Android

独立 Gradle 工程。Android 使用 Kotlin、Compose、Room 和系统通知，首验目标是小米 14。与微信小程序共享业务规则、交互顺序和仓库内的风景素材。App 通过 HTTPS 访问自建同步服务，不依赖微信进程、第三方推送、前台常驻服务或后台长连接。iOS 工程留待后续。

## 工程入口

- [androidApp](androidApp/src/main/kotlin/com/ngyisland/mobile/) 负责登录、界面、Keystore、系统闹钟、通知及后台任务。登录后先读本机数据，首页按账单、待办、项目排列，另一个标签为「我的」。
- [shared](shared/src/commonMain/kotlin/com/ngyisland/mobile/shared/) 负责数据规则、Room、Ktor、冲突处理和提醒状态机。当前验证目标为 Android 和 JVM。
- [自建服务](../sync-server/) 保持桌面 v2 快照接口。App 和小程序走受限移动会话，App 按安装实例管理。先在隔离环境启用移动权限和桌面扩展同步。
- [小程序](../wechat-mini/) 提供业务对照和本地资源。构建时需要同仓的 `wechat-mini/assets` 目录。

界面采用[晴屿方案](../docs/design/android.md)。底栏中央加号可快速记账、新建待办、项目或项目事项。

## 本地验证

使用 [项目配置](.mise.toml) 指定的 JDK 21、Android SDK Platform 35 和 Build Tools 35，SDK 路径写入本机的 `mobile/local.properties`。Gradle Wrapper 固定在 8.11.1。无需修改全局 Java 配置。

以下命令从仓库根目录运行。联调用例只在环回地址启动临时服务，用合成账号、独立数据库和随机端口测试。Windows 使用下列命令，在其他系统使用同目录的 `./gradlew` 和无扩展名的服务可执行文件。

```powershell
cargo build --locked --manifest-path sync-server/Cargo.toml
cargo test --locked --manifest-path sync-server/Cargo.toml
cargo clippy --locked --manifest-path sync-server/Cargo.toml --all-targets -- -D warnings
$env:NGY_SYNC_TEST_BIN = (Resolve-Path sync-server/target/debug/ngy-sync-server.exe).Path
Set-Location mobile
mise exec -- .\gradlew.bat :shared:jvmTest --rerun-tasks
mise exec -- .\gradlew.bat :androidApp:testDebugUnitTest :androidApp:lintDebug :androidApp:assembleDebug :androidApp:assembleRelease
```

- [LoopbackSyncTest](shared/src/jvmTest/kotlin/com/ngyisland/mobile/shared/sync/LoopbackSyncTest.kt) 检查本地事务回滚、离线重开、登录、上传、改期、回执、冲突选择、完成及撤销。缺少 `NGY_SYNC_TEST_BIN` 时联调用例会跳过。换服务二进制后应重新执行，不沿用 Gradle 的上一次测试结果。检查 `shared/build/test-results/jvmTest` 的跳过计数。
- [UpgradePersistenceTest](shared/src/jvmTest/kotlin/com/ngyisland/mobile/shared/db/UpgradePersistenceTest.kt) 用旧版 SQLite 文件执行 Room 迁移再重开。覆盖安装另见[验收单](ACCEPTANCE.md)。
- 调试构建在未登录时提供独立的离线存储自检，只读写样例表。此入口不创建业务记录、提醒或账号。测试真实提醒要使用独立的测试账号。
- 运行小程序测试时在仓库根目录使用 `pnpm exec tsc -p wechat-mini/tsconfig.json --noEmit` 和 `node --experimental-strip-types --test "wechat-mini/tests/*.test.mjs"`。桌面验证按 [AGENTS.md](../AGENTS.md) 执行。

## 提醒及同步

底部通过房子和人像图标切换首页和我的。记账金额使用数字键盘，最多两位小数。点击月账单或记账弹窗中分类栏右侧的「＋」图标即可添加支出或收入分类，创建后自动选中。先升级同步服务以支持 [分类写入](../docs/architecture/contracts.md#ngy-island-独立-app)。离线创建的分类先于关联账单上传，旧服务拒绝时保留待上传数据。

今日和已安排待办可点「批量删除」，逐项选择或全选，今日还可直接选择已完成项。确认后在同一笔本地事务中删除并登记待上传操作，随后逐条同步。普通勾选仍用于完成待办，昨日与历史记录只读。

一次本地提交把业务数据、待上传操作与提醒意图写进同一事务。系统调度成功后才可登记该版本。前台进入、恢复网络、保存及手动刷新触发同步，前台每 30 秒复核。开启提醒后 WorkManager 约每 15 分钟尝试轻量同步，系统可能推迟执行。已登记的本机提醒可以离线触发。

电脑分别显示云端保存和手机最近确认，改期或取消未确认时提醒旧时间仍可能响。迟到不超过 15 分钟的有效未响项可合并补响，超过时仅标逾期。补响不计作准时。单次到期批次在系统栏最多保留 8 个独立子通知，点分组或「查看全部」进入完整清单，逐项查看、完成或稍后 10 分钟。大组成员数、声音与时效均须在目标手机逐项核实。

「我的」可以检查本机开关、系统通知、通知渠道和精确闹钟授权。通知默认隐藏锁屏正文。完成会同步，稍后仅在本机生效。自然到期时锁住数据，同服务同邮箱重新登录后恢复。主动退出会清掉本机草稿和待上传操作，退出前先核对数量。手机获知已撤销后清理缓存。离线期间无法保证收到远端取消或撤销。

## 构建与签名

Android 包名为 `com.ngyisland.mobile`，默认 `versionName=0.1.0`、`versionCode=1`。单 ABI 为 `arm64-v8a`，产物位于 `androidApp/build/outputs/apk/`。以最终 APK 的清单、签名证书指纹和 SHA-256 作为候选版本依据。

没有发布密钥时，Release 产出未签名 APK。Debug 由调试证书签名。两者都不能充当正式同签覆盖升级证据。获准构建正式候选时才从隔离环境注入 `NGY_ANDROID_KEYSTORE`、`NGY_ANDROID_STORE_PASSWORD`、`NGY_ANDROID_KEY_ALIAS`、`NGY_ANDROID_KEY_PASSWORD`，通过 `-PngyVersionCode` 与 `-PngyVersionName` 指定实际版本。保留签名身份，递增版本号。禁止将密钥、密码、真实账号数据或设备日志写进仓库。
