import { act } from "react";
import type { SettingsPluginMarketText } from "../../src/i18n/sections/settings/plugins";

/** Verifies the plugins header search field, cross-locale filtering, empty state, and narrow layout. */
export async function checkPluginMarketSearch(
  market: SettingsPluginMarketText,
  fixture: HTMLElement,
  check: (condition: unknown, label: string) => void,
) {
  const searchInput = document.querySelector<HTMLInputElement>(".external-plugins .settings-group__header .plugin-market-search__input")!;
  check(Boolean(searchInput) && searchInput.placeholder === market.searchPlaceholder, "独立发布的插件标题行包含搜索栏");
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  const typeQuery = async (value: string) => act(async () => {
    setter.call(searchInput, value);
    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const visibleCards = () => [...document.querySelectorAll<HTMLElement>(".plugin-market__grid .plugin-card")];
  const emptyHint = () => document.querySelector<HTMLElement>(".plugin-market__empty")!;
  const allNames = visibleCards().map((item) => item.querySelector(".plugin-card__name")?.textContent);
  const goldName = market.items.goldPrice.name;
  const dingtalkName = market.items.dingtalk.name;
  await typeQuery("钉钉");
  check(visibleCards().some((item) => item.querySelector(".plugin-card__name")?.textContent === dingtalkName)
    && visibleCards().length < allNames.length, "按中文名称即时筛选插件卡片");
  await typeQuery("gold price");
  check(visibleCards().length === 1 && visibleCards()[0].querySelector(".plugin-card__name")?.textContent === goldName,
    "按英文名称匹配插件卡片");
  await typeQuery("@NootGanYu");
  const nootNames = visibleCards().map((card) => card.querySelector(".plugin-card__name")?.textContent);
  check(nootNames.length === 2 && nootNames.includes(goldName) && nootNames.includes(market.items.dianguanjia.name),
    "按作者匹配插件卡片");
  await typeQuery("Au99.99");
  check(visibleCards().length === 1 && visibleCards()[0].querySelector(".plugin-card__name")?.textContent === goldName,
    "按描述关键词匹配插件卡片");
  await act(async () => document.querySelector<HTMLButtonElement>(`button[aria-label='${market.installNamed(goldName)}']`)!.click());
  const goldSwitch = document.querySelector<HTMLInputElement>(`[role=switch][aria-label='${market.enableNamed(goldName)}']`)!;
  check(goldSwitch.checked, "筛选状态下可安装插件并出现启用开关");
  await act(async () => goldSwitch.click());
  check(!goldSwitch.checked, "筛选状态下可切换启用开关");
  await act(async () => document.querySelector<HTMLButtonElement>(`button[aria-label='${market.uninstallNamed(goldName)}']`)!.click());
  await typeQuery("no-such-plugin-xyz");
  check(visibleCards().length === 0 && getComputedStyle(emptyHint()).display === "block" && emptyHint().textContent === market.searchEmpty,
    "无匹配结果时显示空状态提示");
  await act(async () => {
    searchInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  check(searchInput.value === "" && visibleCards().length === allNames.length && getComputedStyle(emptyHint()).display === "none",
    "按 Escape 清空搜索并恢复全部卡片");
  await act(async () => {
    searchInput.focus();
    searchInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  check(document.activeElement !== searchInput, "搜索框为空时再按 Escape 失焦");
  await typeQuery("Au99.99");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-market-search__clear")!.click());
  check(searchInput.value === "" && visibleCards().length === allNames.length && document.activeElement === searchInput,
    "点击清除按钮恢复全部卡片并聚焦搜索栏");
  fixture.style.width = "168px";
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0))));
  });
  const externalHeader = document.querySelector<HTMLElement>(".external-plugins .settings-group__header")!;
  const searchBox = searchInput.closest<HTMLElement>(".plugin-market-search")!;
  check(externalHeader.scrollWidth <= externalHeader.clientWidth + 1
    && searchBox.getBoundingClientRect().right <= fixture.getBoundingClientRect().right + 1,
  "窄布局下插件搜索栏不溢出");
  fixture.style.width = "";
}
