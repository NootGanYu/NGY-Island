import { expiredSession } from "../../services/cache";
import { ApiError, loginWithPassword } from "../../services/api";
import { DEFAULT_SERVER_URL, normalizeServerUrl } from "../../services/config";

function detectTimezone(): string | undefined {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) return zone;
  } catch {
    // Fall back to the server default when the runtime has no timezone database.
  }
  return undefined;
}

function mapLoginError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "resume_original_account") return "请使用原服务和账号恢复待上传数据。";
    if (err.code === "invalid_server") return "请使用与桌面端相同的 HTTPS 同步服务器地址。";
    if (err.code === "invalid_credentials") return "邮箱或密码不正确。";
    if (err.code === "not_eligible") return "当前账号不在小程序白名单内。";
    if (err.code === "v2_sync_required") return "请先在桌面端开启插件同步并完成一次同步。";
    if (err.code === "mobile_disabled") return "服务端尚未开启小程序同步。";
    if (err.code === "rate_limited") return "尝试次数过多，请稍后再试。";
    if (err.code === "network_error") return "网络连接失败，请检查服务器地址或网络状态。";
  }
  return "登录失败，请检查邮箱、密码和服务器地址后重试。";
}

Page({
  data: {
    email: "",
    password: "",
    serverUrl: DEFAULT_SERVER_URL,
    usingDefaultServer: true,
    showServer: false,
    loading: false,
    errorText: "",
    revokedNotice: false,
  },

  onLoad(query) {
    const locked = expiredSession();
    if (locked) {
      this.setData({
        email: locked.user.email,
        serverUrl: locked.serverUrl,
        usingDefaultServer: locked.serverUrl === DEFAULT_SERVER_URL,
        errorText: "登录已过期，重新登录后可继续上传。",
      });
    } else if (query.reason === "revoked") {
      this.setData({ revokedNotice: true });
    }
  },

  onEmailInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ email: event.detail.value, errorText: "" });
  },

  onPasswordInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ password: event.detail.value, errorText: "" });
  },

  onServerInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({
      serverUrl: event.detail.value,
      usingDefaultServer: normalizeServerUrl(event.detail.value) === DEFAULT_SERVER_URL,
      errorText: "",
    });
  },

  onToggleServer() {
    if (this.data.showServer) {
      // Collapsing returns to the default address so no custom input lingers;
      // an expired session must keep its original server to resume uploads.
      const restored = expiredSession()?.serverUrl || DEFAULT_SERVER_URL;
      this.setData({ showServer: false, serverUrl: restored, usingDefaultServer: restored === DEFAULT_SERVER_URL, errorText: "" });
    } else {
      this.setData({ showServer: true, serverUrl: this.data.usingDefaultServer ? "" : this.data.serverUrl });
    }
  },

  async onSubmit() {
    if (this.data.loading) return;
    const email = this.data.email.trim();
    if (!email || !email.includes("@")) {
      this.setData({ errorText: "请输入同步账号的邮箱。" });
      return;
    }
    if (!this.data.password) {
      this.setData({ errorText: "请输入同步账号的密码。" });
      return;
    }
    this.setData({ loading: true, errorText: "" });
    try {
      // An empty input falls back to the built-in address inside loginWithPassword.
      await loginWithPassword(this.data.serverUrl, email, this.data.password, detectTimezone());
      wx.switchTab({ url: "/pages/home/index" });
    } catch (err) {
      this.setData({ errorText: mapLoginError(err) });
    } finally {
      this.setData({ loading: false });
    }
  },
});
