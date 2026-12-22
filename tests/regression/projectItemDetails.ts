import { PROJECTS_STORAGE_KEY } from "../../src/features/projects";
import { withPluginDataLock } from "../../src/lib/pluginDataLock";
import type { ProjectsState } from "../../src/features/projects/types";

const tick = () => new Promise((resolve) => setTimeout(resolve, 15));

export async function checkProjectDetailsAndOrder(
  fixture: HTMLElement,
  click: (selector: string, scope?: ParentNode) => Promise<void>,
  check: (ok: boolean, label: string) => void,
  until: (ready: () => boolean, label: string) => Promise<void>,
) {
  const key = PROJECTS_STORAGE_KEY;
  const longTitle = "超长事项标题_BOOKING_ORDER_NORMAL_".repeat(6).trim();
  const longNote = "第一行备注\n" + "完整展示全部文案内容。".repeat(25);
  const seeded: ProjectsState = {
    projects: [{ id: "A", name: "A", description: "", createdAt: 1, updatedAt: 1 }],
    items: [
      ...Array.from({ length: 8 }, (_, idx) => ({
        id: `filler-${idx}`, projectId: "A", title: `历史事项 ${idx + 1}`, note: "", status: "done" as const,
        previousStatus: "todo" as const, createdAt: idx + 1, updatedAt: idx + 1, completedAt: idx + 1,
      })),
      { id: "old", projectId: "A", title: "旧已完成", note: "", status: "done", previousStatus: "todo",
        createdAt: 10, updatedAt: 10, completedAt: 10 },
      { id: "mid", projectId: "A", title: "中进行中", note: "", status: "inProgress", previousStatus: null,
        createdAt: 20, updatedAt: 20, completedAt: null },
      { id: "new", projectId: "A", title: longTitle, note: longNote, status: "todo", previousStatus: null,
        createdAt: 30, updatedAt: 30, completedAt: null },
    ],
    selectedProjectId: "A",
  };
  localStorage.setItem(key, JSON.stringify(seeded));
  window.dispatchEvent(new StorageEvent("storage", { key }));
  await until(() => fixture.querySelectorAll(".projects-item").length === 11, "Detail/order fixture ready");

  const titles = () => [...fixture.querySelectorAll(".projects-item__title")].map((el) => el.textContent);
  check(titles()[0] === longTitle && titles()[1] === "中进行中" && titles()[2] === "旧已完成",
    "Island orders items newest first regardless of status");

  const bodyBtn = fixture.querySelector<HTMLButtonElement>(".projects-item:nth-child(1) .projects-item__body")!;
  const titleEl = bodyBtn.querySelector<HTMLElement>(".projects-item__title")!;
  check(titleEl.scrollWidth > titleEl.clientWidth, "Long title is truncated in the list row");

  await click(".projects-item:nth-child(1) .projects-item__body");
  const dialog = fixture.querySelector<HTMLElement>('.projects-item-detail[role="dialog"]');
  const texts = [...(dialog?.querySelectorAll(".projects-item-detail__text") ?? [])].map((el) => el.textContent);
  check(dialog?.getAttribute("aria-modal") === "true" && texts[0] === longTitle && texts[1] === longNote,
    "Clicking a row opens a detail modal with full untruncated title and note");

  dialog?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await tick();
  check(!fixture.querySelector(".projects-item-detail") && document.activeElement === bodyBtn,
    "Escape closes item details and restores focus to the row button");

  await click(".projects-item:nth-child(1) .projects-item__body");
  await click(".projects-item-detail__actions button:first-child");
  const editor = fixture.querySelector<HTMLFormElement>(".projects-item-editor");
  const editorInput = editor?.querySelector<HTMLInputElement>("input");
  check(!fixture.querySelector(".projects-item-detail") && !!editor && document.activeElement === editorInput,
    "Edit in item details opens inline editor and focuses title");
  await click(".projects-item-editor__row > button[type=button]");

  await click(".projects-add-trigger");
  const addInput = fixture.querySelector<HTMLInputElement>(".projects-add-item input")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(addInput, "最新添加");
  addInput.dispatchEvent(new Event("input", { bubbles: true }));
  await tick();
  const viewport = fixture.querySelector<HTMLElement>(".projects-panel__items")!;
  viewport.scrollTop = viewport.scrollHeight;
  fixture.querySelector<HTMLButtonElement>(".projects-add-item button[type=submit]")!.click();
  await tick();
  await withPluginDataLock(() => {});
  await until(() => titles()[0] === "最新添加", "Newly added item appears first");
  check(viewport.scrollTop === 0 && titles()[1] === longTitle,
    "Adding a new item places it at the top and scrolls the list to top");
}
