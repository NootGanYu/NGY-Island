import { act } from "react";
import { setNativePluginInstalled } from "../../src/features/plugins/native";
import { setMockTodoSyncSession, todoSyncCalls } from "./settingsMocks";

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

export async function checkTodoSync(openPage: (category: string) => Promise<void>, check: (value: unknown, message: string) => void) {
  await openPage("todos");
  check(!document.querySelector(".editor-panel .todo-sync-panel"), "sync: removed from Todos");
  await act(async () => setNativePluginInstalled("sync", true));
  await openPage("plugin:sync");
  const panel = document.querySelector(".editor-panel")!;
  check(panel.querySelector(".todo-sync-panel"), "sync: the native plugin has a standalone page");
  const row = (title: string) => [...panel.querySelectorAll<HTMLElement>(".settings-row")]
    .find((item) => item.querySelector(".settings-row__title")?.textContent === title);
  const button = (label: string) => [...panel.querySelectorAll<HTMLButtonElement>("button")]
    .find((item) => item.textContent === label);
  const setInput = async (title: string, value: string) => {
    await act(async () => {
      const input = row(title)!.querySelector<HTMLInputElement>("input")!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  check(row("服务器地址")?.querySelector<HTMLInputElement>("input")?.value === "https://fbkjsj.cn/ngy-sync",
    "sync: the server URL defaults to the self-hosted endpoint");
  check(Boolean(row("邮箱") && row("密码") && row("邀请码")), "sync: signed out shows email, password and invite code rows");
  setMockTodoSyncSession({ serverUrl: "https://fbkjsj.cn/ngy-sync", userId: 7, email: "saved@example.com" });
  const sessionKey = "fly-island-todo-sync-session";
  const nonce = localStorage.getItem(sessionKey);
  await act(async () => button("读取账号")!.click());
  await flush();
  check(row("当前账号")?.textContent?.includes("saved@example.com") && localStorage.getItem(sessionKey) === nonce,
    "sync: manually reading a paused account keeps it visible without announcing a session change");
  await act(async () => button("退出登录")!.click());
  await flush();
  await setInput("邮箱", "user@example.com");
  await setInput("密码", "password-123");
  await act(async () => button("注册")!.click());
  await flush();
  check(todoSyncCalls.some((call) => call.command === "todo_sync_register" && call.args.email === "user@example.com"),
    "sync: register sends the native command");
  check(row("当前账号")?.textContent?.includes("user@example.com"), "sync: the signed-in account is displayed");
  const device = () => row("Xiaomi 14 (Android · 12345678)");
  check(device()?.textContent?.includes("权限正常") && device()?.textContent?.includes("手机已安排 1/1"),
    "sync: a phone shows permissions and current-version registration coverage");
  await act(async () => button("撤销此设备")!.click());
  await flush();
  check(todoSyncCalls.some(call => call.command === "todo_sync_mobile_revoke_device" && call.args.installId === "ngy-12345678") &&
    !todoSyncCalls.some(call => call.command === "todo_sync_mobile_revoke_access") &&
    device()?.textContent?.includes("已退出或授权失效") && Boolean(button("撤销小程序授权")),
    "sync: revoking the selected phone keeps mini-program access separate");
  const toggleRow = [...panel.querySelectorAll<HTMLElement>(".settings-row")]
    .find((item) => item.textContent?.includes("启用跨设备同步"))!;
  const toggle = toggleRow.querySelector<HTMLInputElement>("input[role=switch]")!;
  check(toggle.checked && localStorage.getItem("fly-island-sync-account")?.endsWith("#7"),
    "sync: signing in via the enabled plugin starts the account-scoped sync");
  await act(async () => toggle.click());
  check(!toggle.checked, "sync: pausing the plugin stops background sync");
  await act(async () => toggle.click());
  check(toggle.checked && localStorage.getItem("fly-island-todo-sync") === "true", "sync: enabling persists the setting");
  await act(async () => button("立即同步")!.click());
  check(localStorage.getItem("fly-island-todo-sync-request") !== null, "sync: Sync now writes the request signal");
  await act(async () => button("退出登录")!.click());
  await flush();
  check(!row("当前账号") && localStorage.getItem("fly-island-todo-sync") === "false",
    "sync: signing out returns to the login form and disables sync");
  check(!localStorage.getItem("fly-island-sync-account"), "sync: logout clears scope");
  await act(async () => setNativePluginInstalled("sync", false));
  setMockTodoSyncSession(null);
  await flush();
}
