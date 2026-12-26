export type SettingsTodoSyncText = {
  title: string;
  description: string;
  pluginScope: string;
  upgradeTitle: string;
  upgrade: string;
  serverUrl: string;
  serverUrlPlaceholder: string;
  email: string;
  password: string;
  inviteCode: string;
  inviteHint: string;
  accountActions: string;
  login: string;
  register: string;
  working: string;
  loading: string;
  account: string;
  logout: string;
  savedAccount: string;
  noSavedAccount: string;
  readAccount: string;
  syncPaused: string;
  restoreHint: string;
  temporarySession: string;
  errorCredential: string;
  enableSync: string;
  enableDescription: string;
  syncNowTitle: string;
  syncNow: string;
  syncing: string;
  neverSynced: string;
  lastSynced: string;
  conflictNotice: string;
  errorNetwork: string;
  errorCredentials: string;
  errorInvite: string;
  errorEmailTaken: string;
  errorUnauthorized: string;
  errorPayloadTooLarge: string;
  errorVersion: string;
  errorStorage: string;
  errorConflict: string;
  errorManualQuotaLimit: string;
  errorInvalidUrl: string;
  errorUpgradeRequired: string;
  errorMobileDisabled: string;
  errorV2SyncRequired: string;
  errorRateLimited: string;
  errorGeneric: string;
  phoneRevoke: string;
  phoneRevoked: string;
  phoneInactive: string;
  phoneWaiting: string;
  phoneSync: string;
  mobileTitle: string;
  mobileDescription: string;
  mobileStatusLabel: string;
  mobileStatusDisabled: string;
  mobileStatusNotAllowed: string;
  mobileStatusNeedsV2: string;
  mobileStatusNone: string;
  mobileStatusSessions: (count: number) => string;
  mobileRevokeTitle: string;
  mobileRevokeHint: string;
  mobileRevoke: string;
  mobileRevokeConfirm: string;
  mobileRevokeCancel: string;
  mobileRevokedNotice: string;
  mobileRefresh: string;
  conflictsTitle: string;
  conflictsHint: string;
  conflictLocalLabel: string;
  conflictCloudLabel: string;
  conflictKeepLocal: string;
  conflictKeepCloud: string;
  conflictEmptyValue: string;
  conflictEntityLedger: string;
  conflictEntityTodo: string;
  conflictEntityScheduled: string;
  conflictEntityProject: string;
  conflictEntityProjectItem: string;
};

export const zhCN: SettingsTodoSyncText = {
  title: "跨设备同步",
  description: "登录后先拉取云端，再合并本机数据。数据通过 HTTPS 传输，服务端未额外加密，请使用独立密码。",
  pluginScope: "同步插件开关、待办与笔记、项目、记账、AI 额度记录（含 Antigravity 自动记录的账号别名和重置时间，以及备注）及常用配置（含天气城市、上下班和薪资）。不上传剪贴板历史、消息正文、凭据或本机路径。请先更新所有设备，旧版将暂停同步。",
  upgradeTitle: "目前仅同步待办和笔记",
  upgrade: "开启插件同步",
  serverUrl: "服务器地址",
  serverUrlPlaceholder: "https://fbkjsj.cn/ngy-sync",
  email: "邮箱",
  password: "密码",
  inviteCode: "邀请码",
  inviteHint: "注册新账号时必填，由服务端管理员提供。",
  accountActions: "登录或注册",
  login: "登录",
  register: "注册",
  working: "正在处理…",
  loading: "正在读取登录状态…",
  account: "当前账号",
  logout: "退出登录",
  savedAccount: "已保存的账号",
  noSavedAccount: "没有找到已保存的账号，请登录或注册。",
  readAccount: "读取账号",
  syncPaused: "请重新登录小岛",
  restoreHint: "未能自动恢复登录。登录后，已启用的店管家会自动连接。",
  temporarySession: "本次登录有效。未能保存登录状态，退出小岛后需重新登录。",
  errorCredential: "未能恢复上次登录，请重新登录。",
  enableSync: "启用跨设备同步",
  enableDescription: "开启后会把本机待办、每日笔记、计划待办和归档并入当前账号，并按云端最新版本合并。",
  syncNowTitle: "立即同步",
  syncNow: "立即同步",
  syncing: "正在同步…",
  neverSynced: "尚未同步",
  lastSynced: "上次同步",
  conflictNotice: "多台设备修改了相同内容，已合并。请核对最新数据。",
  errorNetwork: "无法连接同步服务，请检查网络后重试。",
  errorCredentials: "邮箱或密码不正确。",
  errorInvite: "邀请码无效，或服务端未开放注册。",
  errorEmailTaken: "该邮箱已注册，请直接登录。",
  errorUnauthorized: "登录已失效，请重新登录。",
  errorPayloadTooLarge: "同步数据超过服务器上限（4 MB）。",
  errorVersion: "数据版本较新，请先升级应用后再同步。",
  errorStorage: "本机存储空间不足，无法保存同步状态。",
  errorConflict: "多台设备同时写入冲突，请稍后重试。",
  errorManualQuotaLimit: "合并后有 AI 工具的手动账号超过 20 条。请清理多余记录后再同步。",
  errorInvalidUrl: "请输入有效的 HTTPS 服务器地址。",
  errorUpgradeRequired: "当前桌面端版本过旧，已暂停写入以防覆盖小程序修改，请先升级应用。",
  errorMobileDisabled: "服务端尚未开启小程序同步功能。",
  errorV2SyncRequired: "请先开启插件同步并完成一次同步，再使用小程序。",
  errorRateLimited: "操作过于频繁，请稍后再试。",
  errorGeneric: "同步失败，请稍后重试。",
  phoneRevoke: "撤销此设备",
  phoneRevoked: "已撤销此设备授权",
  phoneInactive: "已退出或授权失效",
  phoneWaiting: "尚未同步",
  phoneSync: "最近同步",
  mobileTitle: "手机与微信小程序",
  mobileDescription: "在微信小程序使用当前同步账号的邮箱和密码登录。仅同步账单、待办与项目数据，不暴露每日笔记、薪资与桌面配置。",
  mobileStatusLabel: "授权状态",
  mobileStatusDisabled: "服务端未开启小程序访问",
  mobileStatusNotAllowed: "当前账号不在小程序白名单内",
  mobileStatusNeedsV2: "请先开启插件同步并完成一次同步",
  mobileStatusNone: "尚未登录任何小程序设备",
  mobileStatusSessions: (count) => `已授权 ${count} 个小程序会话`,
  mobileRevokeTitle: "撤销小程序授权",
  mobileRevokeHint: "立即使所有小程序会话失效，不影响桌面端登录。",
  mobileRevoke: "撤销小程序授权",
  mobileRevokeConfirm: "确认撤销",
  mobileRevokeCancel: "取消",
  mobileRevokedNotice: "已撤销所有小程序授权。",
  mobileRefresh: "刷新",
  conflictsTitle: "字段同步冲突",
  conflictsHint: "同一条记录的同一字段在两端被同时修改。当前已暂存云端值，请逐项确认保留哪一侧。",
  conflictLocalLabel: "本机候选",
  conflictCloudLabel: "云端当前",
  conflictKeepLocal: "保留本机",
  conflictKeepCloud: "保留云端",
  conflictEmptyValue: "（空）",
  conflictEntityLedger: "账单",
  conflictEntityTodo: "待办",
  conflictEntityScheduled: "计划待办",
  conflictEntityProject: "项目",
  conflictEntityProjectItem: "项目事项",
};

export const en: SettingsTodoSyncText = {
  title: "Cross-device sync",
  description: "Signing in fetches cloud data first and merges it with this device. HTTPS protects transfers. The server stores data without extra encryption. Use a unique password.",
  pluginScope: "Syncs plugin switches, todos, notes, projects, bookkeeping, AI quota records (account aliases, reset times and notes, including automatic Antigravity records) and preferences such as weather city, work hours and salary. Clipboard history, message bodies, credentials and device paths stay local. Update every device first. Older versions will pause sync.",
  upgradeTitle: "Currently syncing todos and notes only",
  upgrade: "Include plugins",
  serverUrl: "Server URL",
  serverUrlPlaceholder: "https://fbkjsj.cn/ngy-sync",
  email: "Email",
  password: "Password",
  inviteCode: "Invite code",
  inviteHint: "Required when registering a new account; provided by the server administrator.",
  accountActions: "Sign in or register",
  login: "Sign in",
  register: "Register",
  working: "Working…",
  loading: "Reading sign-in state…",
  account: "Signed-in account",
  logout: "Sign out",
  savedAccount: "Saved account",
  noSavedAccount: "No saved account found. Sign in or register.",
  readAccount: "Load account",
  syncPaused: "Sign in again",
  restoreHint: "Your last session could not be restored. Dianguanjia will reconnect after sign-in if enabled.",
  temporarySession: "You’re signed in for this session. Sign in again the next time you start the island.",
  errorCredential: "Could not restore the previous session. Sign in again.",
  enableSync: "Enable cross-device sync",
  enableDescription: "Turning this on merges this computer's todos, daily notes, scheduled todos and archives into the current account using the latest cloud version.",
  syncNowTitle: "Sync now",
  syncNow: "Sync now",
  syncing: "Syncing…",
  neverSynced: "Not synced yet",
  lastSynced: "Last synced",
  conflictNotice: "Overlapping changes were merged. Check the latest data.",
  errorNetwork: "Could not reach the sync service. Check the network and try again.",
  errorCredentials: "The email or password is incorrect.",
  errorInvite: "The invite code is invalid or registration is closed.",
  errorEmailTaken: "This email is already registered. Sign in instead.",
  errorUnauthorized: "Your session expired. Sign in again.",
  errorPayloadTooLarge: "The sync data exceeds the server limit (4 MB).",
  errorVersion: "The cloud data uses a newer format. Update the app before syncing.",
  errorStorage: "Not enough local storage to save the sync state.",
  errorConflict: "Concurrent writes conflicted. Try again shortly.",
  errorManualQuotaLimit: "Merging would exceed 20 manual accounts for an AI tool. Remove extra records and sync again.",
  errorInvalidUrl: "Enter a valid HTTPS server URL.",
  errorUpgradeRequired: "This desktop version is too old to write safely alongside the mini program. Update the app first.",
  errorMobileDisabled: "WeChat Mini Program sync is not enabled on the server.",
  errorV2SyncRequired: "Enable plugin sync and complete one sync before using the mini program.",
  errorRateLimited: "Too many attempts. Try again shortly.",
  errorGeneric: "Sync failed. Try again shortly.",
  phoneRevoke: "Revoke this device",
  phoneRevoked: "Device access revoked",
  phoneInactive: "Signed out or inactive",
  phoneWaiting: "Not synced yet",
  phoneSync: "Last sync",
  mobileTitle: "Phones and WeChat Mini Program",
  mobileDescription: "Sign in on the WeChat Mini Program with this sync account's email and password. Only ledger, todos and projects are shared; daily notes, salary and desktop preferences stay private.",
  mobileStatusLabel: "Access status",
  mobileStatusDisabled: "Mini program access is disabled on the server",
  mobileStatusNotAllowed: "This account is not on the mini program allowlist",
  mobileStatusNeedsV2: "Enable plugin sync and sync once first",
  mobileStatusNone: "No active mini program sessions",
  mobileStatusSessions: (count) => `${count} active mini program session${count === 1 ? "" : "s"}`,
  mobileRevokeTitle: "Revoke mini program access",
  mobileRevokeHint: "Immediately invalidates all mini program sessions without signing out desktop.",
  mobileRevoke: "Revoke mini program access",
  mobileRevokeConfirm: "Confirm revoke",
  mobileRevokeCancel: "Cancel",
  mobileRevokedNotice: "All mini program sessions have been revoked.",
  mobileRefresh: "Refresh",
  conflictsTitle: "Field sync conflicts",
  conflictsHint: "The same field was edited on both sides. The cloud value is currently kept; choose which version to keep.",
  conflictLocalLabel: "Local",
  conflictCloudLabel: "Cloud",
  conflictKeepLocal: "Keep local",
  conflictKeepCloud: "Keep cloud",
  conflictEmptyValue: "(empty)",
  conflictEntityLedger: "Ledger",
  conflictEntityTodo: "Todo",
  conflictEntityScheduled: "Scheduled",
  conflictEntityProject: "Project",
  conflictEntityProjectItem: "Project item",
};
