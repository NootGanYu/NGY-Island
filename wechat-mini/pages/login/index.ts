import { ApiError, loginWithCode } from "../../services/api";
import { DEFAULT_SERVER_URL } from "../../services/config";

function mapLoginError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "invalid_server") return "请使用与桌面端相同的 HTTPS 同步服务器地址。";
    if (err.code === "invalid_code") return "登录码无效或已过期，请在桌面端重新生成。";
    if (err.code === "mobile_disabled") return "服务端尚未开启小程序同步。";
    if (err.code === "rate_limited") return "尝试次数过多，请稍后再试。";
    if (err.code === "network_error") return "网络连接失败，请检查服务器地址或网络状态。";
  }
  return "登录失败，请确认 6 位登录码后重试。";
}

Page({
  data: {
    code: "",
    serverUrl: DEFAULT_SERVER_URL,
    showServer: !DEFAULT_SERVER_URL,
    loading: false,
    errorText: "",
    revokedNotice: false,
  },

  onLoad(query) {
    if (query.reason === "revoked") {
      this.setData({ revokedNotice: true });
    }
  },

  onCodeInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ code: event.detail.value.replace(/\D/g, "").slice(0, 6), errorText: "" });
  },

  onServerInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    this.setData({ serverUrl: event.detail.value, errorText: "" });
  },

  onToggleServer() {
    this.setData({ showServer: !this.data.showServer });
  },

  async onSubmit() {
    if (this.data.loading) return;
    if (!this.data.serverUrl.trim()) {
      this.setData({ showServer: true, errorText: "请输入与桌面端相同的同步服务器地址。" });
      return;
    }
    const code = this.data.code.trim();
    if (code.length !== 6) {
      this.setData({ errorText: "请输入完整的 6 位数字登录码。" });
      return;
    }
    this.setData({ loading: true, errorText: "" });
    try {
      await loginWithCode(this.data.serverUrl, code);
      wx.switchTab({ url: "/pages/home/index" });
    } catch (err) {
      this.setData({ errorText: mapLoginError(err) });
    } finally {
      this.setData({ loading: false });
    }
  },
});
