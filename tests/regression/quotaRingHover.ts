import { act } from "react";

export async function checkQuotaHover(ring: HTMLElement, check: (condition: unknown, message: string) => void) {
  const bounds = ring.getBoundingClientRect();
  const targets = ring.querySelectorAll<HTMLButtonElement>(".quota-rings__target");
  const anchor = ring.querySelector(".quota-rings__hover")!;
  const area = anchor.getBoundingClientRect();
  const size = ring.querySelector(".quota-rings")!.getBoundingClientRect();
  check(targets.length === 1 && area.width === size.width && area.height === size.height, "整个环是一个感应区，不再分上下两半");
  const arcs = [...ring.querySelectorAll<SVGPathElement>(".quota-rings__track")];
  check(arcs.every((arc) => arc.getPointAtLength(0).x < arc.getPointAtLength(arc.getTotalLength()).x), "上下弧均从左端起画，剩余额度从右端向左耗尽");
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)); });
  await act(async () => {
    anchor.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  const card = document.querySelector<HTMLElement>(".island-hover-card");
  check(card && getComputedStyle(card).animationName === "none", "悬停后提示立即出现，没有等待和淡入");
  const lines = [...(card?.querySelectorAll(".island-hover-card__line") ?? [])].map((line) => line.textContent);
  check(lines.join("|") === "5 小时 · 剩余 73% · 3 小时 0 分后重置|每周 · 剩余 38% · 5 天 0 小时后重置"
    && card!.getBoundingClientRect().left >= bounds.right,
    `悬停在右侧一次显示两项额度和各自的重置时间：${lines.join("|")}`);
  await act(async () => { anchor.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: document.body })); });
  const agent = () => getComputedStyle(ring).backgroundColor;
  const resting = agent();
  await act(async () => targets[0].focus());
  await settle();
  check(agent() !== resting && getComputedStyle(ring.querySelector(".quota-rings > svg")!).transform === "none"
    && getComputedStyle(ring.querySelector(".quota-rings")!, "::before").content === "none",
    "聚焦时沿用 3.4.3 的底色高亮，环不抬起、没有阴影");
  await act(async () => targets[0].blur());
}

export async function checkManualQuotaHover(
  probe: HTMLElement, locale: "zh-CN" | "en", check: (condition: unknown, message: string) => void,
  commands: string[], toggle: () => Promise<void>, clicked: string[],
) {
  const key = "fly-island-agent-manual-quota-resets";
  const sync = async (value: unknown) => {
    const newValue = JSON.stringify(value);
    await act(async () => {
      localStorage.setItem(key, newValue);
      window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: localStorage }));
    });
  };
  const ring = (id: string) => probe.querySelector<HTMLElement>(`.agent-quota__agent--${id}`)!;
  const button = (id: string) => ring(id).querySelector("button")!;
  const badge = (id: string) => ring(id).querySelector<HTMLElement>(".quota-rings__badge")!;
  const tooltip = () => document.querySelector<HTMLElement>(".island-hover-card")!;
  const lines = () => [...tooltip().querySelectorAll(".island-hover-card__line")].map((line) => line.textContent ?? "");
  const heading = locale === "en" ? "Manual records" : "手动记录";
  const due = locale === "en" ? "Due" : "已到期";
  const hover = async (source: string, enter: boolean) => {
    const target = button(source);
    await act(async () => {
      target.dispatchEvent(new PointerEvent(enter ? "pointerover" : "pointerout", { bubbles: true, relatedTarget: document.body }));
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  };
  const now = Date.now();
  const item = (alias: string, minutes: number, note?: string) => ({ id: alias, alias, resetsAt: now + minutes * 60_000, note });
  const future = [item("Far", 3000), item("Near", 20, "备用")];
  const all = [item("Past", -10), ...future, item("Old", -60)];
  const row = probe.querySelector<HTMLElement>(".agent-quota")!;
  const originalLabel = button("claudeCode").ariaLabel;
  check(!probe.querySelector(".quota-rings__badge") && originalLabel?.includes("73%"), "No manual records leaves the original automatic hint intact");
  await sync({ antigravity: future });
  const agy = ring("antigravity");
  const bounds = agy.getBoundingClientRect();
  const neutral = badge("antigravity");
  const neutralColor = getComputedStyle(neutral).backgroundColor;
  check(agy.querySelectorAll(".quota-rings__fill--unknown").length === 2 && neutral.textContent === "2"
    && getComputedStyle(neutral).pointerEvents === "none" && neutral.getBoundingClientRect().bottom <= bounds.bottom + 0.5,
    "A manual-only dim ring has a neutral count inside its original bounds without intercepting hits");
  check(row.offsetHeight === 24 && row.scrollHeight === 24 && agy.querySelectorAll("button").length === 1
    && button("antigravity").offsetWidth === 24 && button("antigravity").offsetHeight === 24, "One 24px hit area and row without overflow");
  await hover("antigravity", true);
  check(tooltip().getBoundingClientRect().left >= bounds.right && getComputedStyle(tooltip()).animationName === "none"
    && lines()[0] === heading && lines()[1].includes("Near") && lines()[1].includes("备用") && lines()[2].includes("Far"),
    "The immediate right card lists only the manual group, nearest first, with notes");
  const seven = ["claudeCode", "codex", "dsh", "workbuddy", "kimiCode", "zcode", "antigravity"];
  await sync(Object.fromEntries([...seven, "relay", "minimax"].map((source) => [source, all])));
  check(seven.every((source) => badge(source)?.textContent === "4") && probe.querySelectorAll(".quota-rings__badge").length === 7
    && getComputedStyle(badge("antigravity")).backgroundColor !== neutralColor && lines()[1].includes("Old") && lines()[1].includes(due)
    && lines()[2].includes("Past") && lines()[3].includes("Near") && lines()[4].includes("Far"),
    "A storage event updates all seven counts, the emphasized color and the already-open sorted card");
  await hover("antigravity", false);
  await act(async () => button("antigravity").click());
  check(clicked.length === 1 && clicked[0] === "antigravity" && ring("antigravity") === agy,
    "Clicking a normal ring opens its manual records editor");
  await hover("claudeCode", true);
  check(lines()[0].includes("73%") && lines()[1].includes("38%") && lines()[2] === heading
    && lines()[3].includes("Old") && button("claudeCode").ariaLabel?.includes("备用"), "Both automatic windows precede the manual group, also readable by keyboard");
  await hover("claudeCode", false);
  await act(async () => button("dsh").focus());
  check(lines()[0] !== heading && lines()[1] === heading, "DSH keeps its read failure before the manual list on keyboard focus");
  await act(async () => button("dsh").blur());
  const logins = () => commands.filter((cmd) => cmd === "open_workbuddy_login").length;
  const before = logins();
  await act(async () => button("workbuddy").click());
  check(logins() === before + 1, "WorkBuddy sign-in still opens once when a badge is present");
  await toggle();
  check(!ring("antigravity") && badge("codex"), "The quota toggle hides a manual-only source without affecting others");
  await toggle();
  check(badge("antigravity").textContent === "4", "Showing the source again restores its records");
  const long = Array.from({ length: 20 }, (_, index) => item(String(index).padStart(40, "字"), index + 5, "长".repeat(80)));
  await sync({ antigravity: long });
  const quotaRow = probe.querySelector<HTMLElement>(".agent-quota")!;
  quotaRow.style.fontFamily = '"Segoe UI", "Microsoft YaHei", sans-serif';
  check(quotaRow.offsetHeight === 24 && quotaRow.scrollHeight === 24, "Two-digit badges stay inside the row with a different local font");
  quotaRow.style.removeProperty("font-family");
  await hover("antigravity", true);
  const card = tooltip();
  const box = card.getBoundingClientRect();
  check(badge("antigravity").textContent === "20" && lines().length === 21 && box.left >= agy.getBoundingClientRect().right
    && box.bottom <= innerHeight && card.scrollWidth <= card.clientWidth + 1
    && [...card.querySelectorAll(".island-hover-card__line > span")].every((node) => node.scrollWidth <= node.clientWidth + 1),
    "Twenty full-length notes stay on the right and wrap inside the window");
  if (card.scrollHeight > card.clientHeight) {
    await act(async () => { button("antigravity").dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })); });
    check(card.scrollTop + card.clientHeight >= card.scrollHeight - 1, "Keyboard users can reach the last record without leaving the ring");
    await act(async () => { button("antigravity").dispatchEvent(new WheelEvent("wheel", { deltaY: -120, bubbles: true })); });
    check(card.scrollTop + card.clientHeight < card.scrollHeight, "The wheel reads a long list without moving focus to the tooltip");
  }
  await hover("antigravity", false);
  await sync({});
  await hover("claudeCode", true);
  check(!probe.querySelector(".quota-rings__badge") && lines().length === 2 && button("claudeCode").ariaLabel === originalLabel,
    "Clearing records restores the automatic card and removes every manual group");
  await hover("claudeCode", false);
}
