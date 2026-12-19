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
  resumeSync: string;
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
  errorInvalidUrl: string;
  errorGeneric: string;
};

export const zhCN: SettingsTodoSyncText = {
  title: "跨设备同步",
  description: "登录后先拉取云端，再合并本机数据。数据通过 HTTPS 传输，服务端未额外加密，请使用独立密码。",
  pluginScope: "同步插件开关、待办与笔记、项目、记账和常用配置（含天气城市、上下班及薪资设置）。不上传剪贴板历史、消息正文、凭据或本机路径。请先更新所有设备，旧版将暂停同步。",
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
  syncPaused: "同步已暂停",
  restoreHint: "读取本机保存的账号可能需要系统授权。",
  resumeSync: "授权并恢复",
  errorCredential: "无法访问系统凭据，请检查授权后重试。",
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
  errorInvalidUrl: "请输入有效的 HTTPS 服务器地址。",
  errorGeneric: "同步失败，请稍后重试。",
};

export const en: SettingsTodoSyncText = {
  title: "Cross-device sync",
  description: "Signing in fetches cloud data first and merges it with this device. HTTPS protects transfers. The server stores data without extra encryption. Use a unique password.",
  pluginScope: "Includes plugin switches, todos, notes, projects, bookkeeping and preferences such as weather city, work hours and salary. Clipboard history, message bodies, credentials and device paths stay local. Update every device first. Older versions will pause sync.",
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
  syncPaused: "Sync paused",
  restoreHint: "Accessing your saved account may require system approval.",
  resumeSync: "Authorize and resume",
  errorCredential: "Cannot access system credentials. Check permissions and try again.",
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
  errorInvalidUrl: "Enter a valid HTTPS server URL.",
  errorGeneric: "Sync failed. Try again shortly.",
};
