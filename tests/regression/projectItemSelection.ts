import { PROJECTS_STORAGE_KEY } from "../../src/features/projects";
import { itemsByFilter } from "../../src/features/projects/model";
import type { ProjectsState } from "../../src/features/projects/types";

export async function checkProjectSelection(
  fixture: HTMLElement,
  peer: Document,
  click: (selector: string, scope?: ParentNode) => Promise<void>,
  check: (ok: boolean, label: string) => void,
  until: (ready: () => boolean, label: string) => Promise<void>,
) {
  const read = () => localStorage.getItem(PROJECTS_STORAGE_KEY);
  const before = read();
  const state = JSON.parse(before!) as ProjectsState;
  const rows = itemsByFilter(state.items.filter((item) => item.projectId === state.selectedProjectId)).all;
  const first = ".projects-item:nth-child(1) .projects-item__check";
  const second = ".projects-item:nth-child(2) .projects-item__check";
  const remove = ".projects-bulk__danger";
  const cancel = ".projects-bulk button:last-child";
  const progress = fixture.querySelector('[role="progressbar"]')?.getAttribute("aria-valuetext");

  await until(() => peer.querySelectorAll(".projects-settings__item").length === state.items.length, "Peer items loaded");
  await click(".projects-settings__check", peer);
  check(read() === before && !fixture.querySelector(".projects-item__check:checked"),
    "Settings selection leaves storage and the island selection untouched");
  await click(".projects-settings__check", peer);
  await click(first);
  await click(second);
  check(read() === before && fixture.querySelector(remove)?.textContent === "2" &&
    fixture.querySelector('[role="progressbar"]')?.getAttribute("aria-valuetext") === progress,
    "Two checks change only the selection count");
  await click('.projects-filter[data-status="todo"]');
  check(!fixture.querySelector(".projects-item__check:checked") && !!fixture.querySelector(remove + ":disabled"),
    "Changing filters drops the selection");
  await click('.projects-filter[data-status="all"]');
  await click(first);
  await click(second);
  await click(remove);
  check(!!fixture.querySelector(".projects-panel__warning") && read() === before, "Bulk delete requires confirmation");
  await click(cancel);
  check(read() === before && fixture.querySelectorAll(".projects-item__check:checked").length === 2,
    "Cancel keeps all records and selected rows");
  await click(remove);
  await click(remove);
  const after = JSON.parse(read()!) as ProjectsState;
  const removed = new Set(rows.slice(0, 2).map((item) => item.id));
  check(JSON.stringify(after.items) === JSON.stringify(state.items.filter((item) => !removed.has(item.id))) &&
    !fixture.querySelector(".projects-item__check:checked"), "Confirmation deletes exactly the selected rows");
}
