import { act } from "react";

/** Keep the fixture independent of network speed and availability. */
export function mockPluginAuthorAvatars() {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith("https://avatars.githubusercontent.com/")) return originalFetch(input, options);
    return new Response(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="10"/></svg>'], { type: "image/svg+xml" }));
  };
}

/** Card name key → the GitHub logins its authors link to, in the order they must show. */
const CONTRIBUTED: Readonly<Record<string, string>> = {
  telegram: "baiyu0111",
  codebuddy: "yiumanlenong",
  antigravity: "lilipeng0615-cyber",
  calendarMarks: "gyl-coding",
  battery: "QXiaoLingShang",
  relay: "yiumanlenong",
  centeredClock: "SeanWang114514",
  appleMusicLyrics: "YTC0408",
  screenshot: "Philipfanw",
  "window-topmost": "Philipfanw",
  offWorkCountdown: "yiumanlenong",
  externalStorage: "ChenWooong",
  minimax: "YTC0408",
  "doubao-sessions": "Xiaoye450",
  "device-battery": "Anobod1119",
  "eye-care": "zloghs",
  "wireless-battery": "zloghs",
};

/**
 * Each card's authors: text-only links to GitHub with no avatar images, staying on one line.
 */
export async function checkPluginAuthors(
  cards: HTMLElement[],
  items: Readonly<Record<string, { name: string }>>,
  listLabel: string,
  check: (condition: unknown, message: string) => void,
) {
  const idByName = new Map(Object.entries(items).map(([id, item]) => [item.name, id]));
  const wrong = cards.filter((card) => {
    const id = idByName.get(card.querySelector("h3")?.textContent ?? "") ?? "";
    const contributor = CONTRIBUTED[id];
    const expected = id === "goldPrice" ? ["NootGanYu"] : contributor ? [contributor, "flyl1u"] : ["flyl1u"];
    const list = card.querySelector(`ul[aria-label='${listLabel}']`);
    const links = [...(list?.querySelectorAll<HTMLAnchorElement>("a") ?? [])];
    const names = links.map((link) => link.querySelector(".plugin-author__name")?.textContent);
    return links.map((link) => link.getAttribute("href")).join() !== expected.map((login) => `https://github.com/${login}`).join()
      || names.join() !== expected.map((login) => login === "flyl1u" ? "flyliu" : login).join();
  });
  check(cards.length > 0 && wrong.length === 0, "Cards list the contributor first and flyliu second, each linked to GitHub; our own list flyliu once");
  check(!document.querySelector(".plugin-card .plugin-author__avatar"), "Plugin cards do not show GitHub avatars");

  const oneLine = () => [...document.querySelectorAll<HTMLElement>(".plugin-card .plugin-authors")].every((row) => {
    const tops = [...row.children].map((item) => item.getBoundingClientRect().top);
    return new Set(tops).size === 1 && row.scrollWidth <= row.clientWidth;
  });
  const fixture = document.getElementById("fixture")!;
  const wideOk = oneLine();
  fixture.style.width = "168px";
  await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
  check(wideOk && oneLine(), "Author text links stay on one line and truncate cleanly on narrow cards");
  fixture.style.width = "";
  await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
}
