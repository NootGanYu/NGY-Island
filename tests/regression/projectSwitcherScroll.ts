import type { ProjectsState } from "../../src/features/projects/types";

/** Verify compact overflow chevrons, edge fade, and vertical-wheel horizontal scrolling. */
export async function checkProjectSwitcherScroll(
  fixture: HTMLElement,
  storageKey: string,
  check: (ok: boolean, label: string) => void,
  until: (ready: () => boolean, label: string) => Promise<void>,
) {
  const prev = localStorage.getItem(storageKey);
  const tick = () => new Promise((resolve) => setTimeout(resolve, 25));
  const many: ProjectsState = {
    projects: Array.from({ length: 10 }, (_, i) => ({
      id: `p${i}`,
      name: `项目名称-${i + 1}`,
      description: "",
      createdAt: i + 1,
      updatedAt: i + 1,
    })),
    items: [],
    selectedProjectId: "p0",
  };
  try {
    // Wait until a compact pair fits without overflow first.
    check(fixture.querySelectorAll(".projects-switcher__nav").length === 0,
      "Switcher hides scroll arrows when all project tabs fit");

    localStorage.setItem(storageKey, JSON.stringify(many));
    window.dispatchEvent(new StorageEvent("storage", { key: storageKey }));
    await until(() => fixture.querySelectorAll(".projects-switcher__nav").length === 2,
      "Overflowing project tabs show compact left/right scroll arrows");

    const strip = fixture.querySelector<HTMLElement>(".projects-switcher__tabs")!;
    const [leftBtn, rightBtn] = [...fixture.querySelectorAll<HTMLButtonElement>(".projects-switcher__nav")];
    check(leftBtn.disabled && !rightBtn.disabled && strip.dataset.fade === "right",
      "At start, left arrow is disabled and right edge fades");

    // Vertical wheel translates to horizontal scroll when overflowing.
    const wheel = new WheelEvent("wheel", { deltaY: 160, bubbles: true, cancelable: true });
    strip.dispatchEvent(wheel);
    await tick();
    check(wheel.defaultPrevented && strip.scrollLeft > 0,
      "Vertical wheel scrolls overflowing project tabs horizontally");

    // Clicking the right arrow advances further; left arrow returns toward start.
    const afterWheel = strip.scrollLeft;
    rightBtn.click();
    await until(() => strip.scrollLeft > afterWheel || rightBtn.disabled, "Right arrow scrolls project tabs");
    const scrolled = strip.scrollLeft;
    check(!leftBtn.disabled && (strip.dataset.fade === "both" || strip.dataset.fade === "left"),
      "Scrolled strip enables left arrow and updates edge fade");

    // Jump to the end via direct scrollLeft assignment to confirm right boundary state.
    strip.scrollLeft = strip.scrollWidth;
    strip.dispatchEvent(new Event("scroll"));
    await until(() => rightBtn.disabled && strip.dataset.fade === "left",
      "At end, right arrow is disabled and only left edge fades");

    leftBtn.click();
    await until(() => strip.scrollLeft < scrolled || strip.scrollLeft < strip.scrollWidth - strip.clientWidth,
      "Left arrow scrolls back toward start");
    check(fixture.querySelector<HTMLElement>(".projects-panel")!.scrollWidth <=
      fixture.querySelector<HTMLElement>(".projects-panel")!.clientWidth,
      "Switcher overflow controls do not widen the island panel");
  } finally {
    if (prev === null) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, prev);
    window.dispatchEvent(new StorageEvent("storage", { key: storageKey }));
    await tick();
  }
}
