import { act } from "react";
import { TRANSLATIONS } from "../../src/i18n";

/** Installing a card moves it to the front of the market without dragging the scrolled settings page to the top. */
export async function checkPluginInstallKeepsScroll(
  open: (category: string) => Promise<void>,
  check: (value: unknown, label: string) => void,
) {
  const market = TRANSLATIONS["zh-CN"].settings.plugins.market;
  const name = market.items.battery.name;
  await open("plugins");
  const panel = document.querySelector<HTMLElement>(".editor-panel")!;
  const cards = () => [...document.querySelectorAll<HTMLElement>(".plugin-card")];
  const card = () => cards().find((item) => item.querySelector("h3")?.textContent === name)!;
  const action = () => card().querySelector<HTMLButtonElement>(".plugin-card__action")!;
  const center = () => {
    const panelBox = panel.getBoundingClientRect();
    const cardBox = card().getBoundingClientRect();
    panel.scrollTop += cardBox.top - panelBox.top - (panel.clientHeight - cardBox.height) / 2;
  };
  center();
  await act(async () => { action().focus(); });
  const before = panel.scrollTop;
  check(before > 0 && action().textContent === market.install, "The battery install button is scrolled into view");
  await act(async () => { action().click(); });
  check(card().classList.contains("plugin-card--installed"), "Installing marks the card installed and moves it into the installed group");
  check(Math.abs(panel.scrollTop - before) <= 1, `Installing keeps the settings page scroll position (${before} -> ${panel.scrollTop})`);
  await act(async () => { action().click(); });
  check(!card().classList.contains("plugin-card--installed"), "Uninstalling the battery card restores the market");
}
