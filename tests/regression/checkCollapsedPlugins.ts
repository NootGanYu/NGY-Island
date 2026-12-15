import { setNativePluginInstalled, setNativePluginEnabled } from "../../src/features/plugins/native";

export async function checkCollapsedPlugins(
  update: (action: () => void | Promise<void>) => Promise<void>,
  check: (condition: unknown, label: string) => void,
  commands: readonly string[],
  openedPage: () => string | null,
  hideCountdown: (hidden: boolean) => void,
  button: () => HTMLElement,
) {
  const gold = () => document.querySelector<HTMLButtonElement>(".island__status-slot .gold-price-bar");
  check(!gold() && !commands.includes("get_gold_quote"), "未安装时不显示也不请求金价");
  await update(() => { setNativePluginInstalled("goldPrice", true); });
  await update(() => gold()?.click());
  check(openedPage() === "goldPrice" && gold()?.textContent?.includes("798.11"), "独立金价位显示报价并可打开详情");
  await update(() => { setNativePluginEnabled("goldPrice", false); });
  check(!gold(), "停用后不显示金价");
  await update(() => { setNativePluginInstalled("goldPrice", false); });
  await update(() => { setNativePluginInstalled("offWorkCountdown", true); });
  const countdown = () => document.querySelector<HTMLButtonElement>(".island__status-slot .off-work-countdown__collapsed");
  await update(() => countdown()?.click());
  check(openedPage() === "offWorkCountdown" && !button().contains(countdown()), "倒计时使用独立布局位并可打开插件页");
  await update(() => hideCountdown(true));
  check(!countdown(), "隐藏布局位后岛上不渲染倒计时");
  await update(() => { setNativePluginInstalled("offWorkCountdown", false); hideCountdown(false); });
}
