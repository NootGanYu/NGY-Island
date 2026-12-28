import { useLayoutEffect, useState } from "react";
import { createCollapsedTextMeasure } from "./collapsedTextMeasure";
import { collapsedChromeWidth, type MeasureCollapsedText } from "./collapsedWidth";

type CollapsedChrome = { width: number; shelfWidth: number; withOptional?: number; measure?: MeasureCollapsedText };
const NONE: CollapsedChrome = { width: 0, shelfWidth: 0 };
const BAR = ".island__collapsed:not(.island__collapsed--notice)";

/** Wait for the actual bar to grow before admitting the badge. Never resize from the animated width. */
export function useOptionalStatusVisibility(minimum: number | null) {
  useLayoutEffect(() => {
    if (minimum === null) return;
    const bar = document.querySelector<HTMLElement>(BAR);
    if (!bar) return;
    const update = () => bar.toggleAttribute("data-optional-fits", bar.offsetWidth >= minimum);
    const sizes = new ResizeObserver(update);
    sizes.observe(bar);
    update();
    return () => {
      sizes.disconnect();
      bar.removeAttribute("data-optional-fits");
    };
  }, [minimum]);
}

/**
 * For the automatic width: how much of the collapsed bar is not its text (collapsedChromeWidth),
 * and how to measure the text in the bar's font (`fontKey` names the chosen font). Only what keeps
 * its own width whatever the island's is read: the status slots, the side space and the update dot.
 * The song's cover is left to the caller, which knows it before it is drawn.
 */
export function useCollapsedChrome(enabled: boolean, fontScale: number, fontKey: string) {
  const [chrome, setChrome] = useState(NONE);
  useLayoutEffect(() => {
    if (!enabled) return;
    const bar = document.querySelector<HTMLElement>(BAR);
    if (!bar) return;
    let frame = 0;
    let measured = "";
    let measureText: MeasureCollapsedText | undefined;
    const outerWidth = (node: HTMLElement) => {
      const style = getComputedStyle(node);
      return node.offsetWidth + parseFloat(style.marginLeft || "0") + parseFloat(style.marginRight || "0");
    };
    const statusSlots = () => [...bar.querySelectorAll<HTMLElement>(":scope > .island__clock-side > .island__status-slot")];
    const measure = (fontsChanged = false) => {
      const style = getComputedStyle(bar);
      const present = statusSlots().filter((node) => node.dataset.collapsedPresence !== "leaving");
      const optional = present.find((node) => node.classList.contains("island__status-slot--optional"));
      const status = optional ? present.filter((node) => node !== optional) : present;
      const gap = parseFloat(style.columnGap || "0");
      const shelf = status.find((node) => node.querySelector(".island-shelf-count") !== null);
      const shelfWidth = shelf ? Math.ceil(outerWidth(shelf) + gap) : 0;
      const dot = bar.querySelector<HTMLElement>(".island__open-button > .island-update-dot");
      const width = Math.ceil(collapsedChromeWidth({
        status: status.map(outerWidth),
        gap,
        padding: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
        textExtras: dot ? outerWidth(dot) + parseFloat(getComputedStyle(dot.parentElement!).columnGap || "0") : 0,
      }));
      let withOptional: number | undefined;
      if (optional) {
        // A centered clock needs two equal sides, even when all the icons are on the right.
        const imbalance = bar.classList.contains("island__collapsed--centered-clock")
          ? present.reduce((delta, slot) => delta + (outerWidth(slot) + gap) *
              (slot.parentElement?.classList.contains("island__clock-side--end") ? 1 : -1), 0) : 0;
        withOptional = Math.ceil(width + outerWidth(optional) + gap + Math.abs(imbalance));
      }
      const pixelFont = bar.closest(".stage--font-pixel") !== null;
      const key = `${width}\u001f${withOptional}\u001f${shelfWidth}\u001f${style.fontFamily}\u001f${pixelFont}`;
      if (key === measured && !fontsChanged) return;
      measured = key;
      measureText = createCollapsedTextMeasure(style.fontFamily, pixelFont, fontScale);
      setChrome({ width, withOptional, shelfWidth, measure: measureText });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => measure()); };
    const sizes = new ResizeObserver(schedule);
    const observe = () => {
      sizes.disconnect();
      for (const slot of statusSlots()) sizes.observe(slot);
      schedule();
    };
    const children = new MutationObserver((records) => {
      let needsObserve = false;
      let needsMeasure = false;
      for (const { target } of records) {
        const element = target instanceof Element ? target : target.parentElement;
        if (!element) continue;
        if (target === bar || element.classList.contains("island__clock-side") || element.classList.contains("island__status-slot")) {
          needsObserve = true;
          break;
        }
        // Mutations inside `.island__text-slot` (lyrics, countdowns, rotating todos) do not affect
        // chrome width except when `.island-update-dot` mounts directly on `.island__open-button`.
        if (element.closest(".island__text-slot")) {
          if (element.classList.contains("island__open-button")) needsMeasure = true;
          continue;
        }
        needsMeasure = true;
      }
      if (needsObserve) observe();
      else if (needsMeasure) schedule();
    });
    children.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-collapsed-presence"] });
    // A font that arrives late changes what the text measures.
    const fontsLoaded = () => measure(true);
    document.fonts.addEventListener("loadingdone", fontsLoaded);
    // Before the first paint, so the island is never drawn at a width without its contents.
    measure();
    observe();
    return () => {
      cancelAnimationFrame(frame); sizes.disconnect(); children.disconnect();
      document.fonts.removeEventListener("loadingdone", fontsLoaded);
    };
  }, [enabled, fontScale, fontKey]);
  return enabled ? chrome : NONE;
}
