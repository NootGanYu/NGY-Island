import { act } from "react";
import { emit } from "@tauri-apps/api/event";
import { DIANGUANJIA_STATE_CHANGED_EVENT } from "../../src/features/dianguanjia";
import { setNativePluginInstalled } from "../../src/features/plugins/native";

export async function checkDianguanjiaBar({ mount, unmount, settle, check }: {
  mount: () => void;
  unmount: () => void;
  settle: (ms: number) => Promise<void>;
  check: (condition: unknown, message: string) => void;
}) {
  const key = "fly-island-settings";
  const settings = JSON.parse(localStorage.getItem(key)!);
  const manual = new URLSearchParams(location.search).has("manual");
  setNativePluginInstalled("dianguanjia", true);
  setNativePluginInstalled("bookkeeping", true);
  localStorage.setItem("fly-island-bookkeeping", JSON.stringify({ showInCollapsed: true, records: [
    { id: "bill", kind: "expense", category: "test", amountCents: 285900, occurredAt: Date.now() },
  ] }));
  const rest = async () => { for (let i = 0; i < 4; i++) await settle(200); };
  const setup = async (limit: number, hidden = false) => {
    await act(async () => { unmount(); });
    localStorage.setItem("fly-island-todos", JSON.stringify([{ id: "test", title: "今日对账", completed: false, createdAt: Date.now() }]));
    localStorage.setItem("fly-island-active-todo", "test");
    localStorage.setItem(key, JSON.stringify({
      ...settings, collapsedScale: 0.92, collapsedAutoWidth: !manual, collapsedWidth: limit,
      collapsedAutoWidthMin: 160, collapsedAutoWidthMax: limit, collapsedPadding: 15,
      collapsedHidden: hidden ? ["music", "dianguanjia"] : ["music"], collapsedPriority: ["todo", "agent", "lyrics"],
    }));
    await act(async () => { mount(); });
    await rest();
  };
  const push = async (pending: number, live = false, id = "test-1") => {
    const now = Date.now();
    const event = { title: "门店掉线", body: "示例门店", eventId: id, category: "session", seq: 2,
      occurredAt: now, receivedAt: now, level: "warning" };
    await act(async () => emit(DIANGUANJIA_STATE_CHANGED_EVENT, {
      enabled: true, status: "connected", isLive: live, cursor: 2, events: [event], liveEvent: live ? event : null,
      panel: { headline: "test", tone: pending ? "warning" : "normal", updatedAt: now, ttlSeconds: 300,
        collapsedText: pending ? `${pending} 条待处理` : "点金 ¥244.05", metrics: [{ label: "待处理", value: String(pending) }], rows: [] },
    }));
    if (!live) await rest();
  };
  const badge = () => document.querySelector<HTMLButtonElement>(".dgj-collapsed");
  const visible = () => { const button = badge(); return button && getComputedStyle(button).visibility === "visible"; };
  const geometry = () => [".island__collapsed", ".island__text-slot", ".bookkeeping__collapsed"].map((selector) => {
    const { left, width } = document.querySelector(selector)!.getBoundingClientRect();
    return [left, width].join(",");
  }).join("|");

  await setup(190);
  await push(0);
  check(!badge(), "正常快照即使有余额和历史提醒也不显示角标");
  const narrow = geometry();
  await push(3);
  check(!visible() && geometry() === narrow, "空间不足时待办、记账、岛宽与无角标时完全一致");
  check(!document.querySelector(".dgj-alert-popup"), "补拉快照不会弹出新异常");
  await push(3, true);
  check(document.querySelector(".dgj-alert-popup__count")?.textContent === "1 条报警" && !badge(), "放不下待处理角标时仍会显示未读报警数");
  await act(async () => document.querySelector<HTMLButtonElement>("[data-dianguanjia-alert] > .island__open-button")!.click());
  await rest();
  check(document.querySelector(".dgj-reminders")?.textContent?.includes("门店掉线"), "点击弹条直达店管家提醒");

  await setup(400);
  await push(0);
  const before = geometry();
  await push(3, true, "new");
  check(document.querySelector(".dgj-alert-popup") && !badge(), "报警预览期间不重复显示待处理数量");
  await settle(1100);
  await rest();
  const task = document.querySelector<HTMLElement>(".island__active-task")!;
  check(visible() && badge()?.textContent === "3" && badge()?.querySelector("svg") && task.scrollWidth <= task.clientWidth,
    "报警结束后恢复完整待办，空间足够时显示图标和待处理数量");
  await push(123);
  check(visible() && badge()?.textContent === "99+" && badge()?.title.includes("123"), "大数缩写保留完整标题");
  await push(0);
  check(!badge() && geometry() === before, "清零后恢复原有布局且没有残留间距");
  await push(2);
  await act(async () => badge()?.click());
  await rest();
  check(document.querySelector(".dgj-reminders"), "点击待处理数量打开提醒");

  await setup(400, true);
  await push(3);
  check(!badge(), "外观设置隐藏角标");
  await push(3, true, "hidden");
  check(!document.querySelector(".dgj-alert-popup") && !badge(), "用户显式关闭收起栏店管家时，沿用静默设置");
}
