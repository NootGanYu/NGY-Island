import { useEffect, useRef, useState } from "react";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { listenIslandHover, releaseIslandHoverFocus, takeIslandHoverFocus } from "./api";
import { HOVER_FOCUS_DWELL_MS, HOVER_FOCUS_RELEASE_MIN_MS, HOVER_FOCUS_RETRY_MS, hoverFocusAction } from "./hoverFocus";
import { isEditingText } from "./useHoverExpand";
import type { IslandMode } from "./types";
import { isIslandPickerOpen } from "../../lib/islandPicker";

/**
 * Text selected in a mail or message reader while the island has focus (being copied).
 * Once another app is clicked the island loses the focus and the selection stops counting.
 */
export function hasIslandSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !document.hasFocus()) return false;
  const node = selection.anchorNode;
  const element = node instanceof Element ? node : node?.parentElement;
  return Boolean(element?.closest(".message-notice, .qq-mail-reader") && selection.toString().trim());
}

function logFocusError(error: unknown) {
  console.error("Failed to move focus for the island", error);
  return true;
}

/**
 * While the cursor rests on the expanded island, the island holds the keyboard focus,
 * so its shortcuts work even when it opened on hover with another app focused. The
 * focus goes back to that app when the cursor leaves or the island collapses; a text
 * field being edited keeps it until the island collapses or the field loses focus.
 * `blocked` (game mode) stops it taking the focus. Rules in hoverFocus.ts.
 *
 * Leaving the panel hands the focus back only after `releaseDelayMs` (the hover close delay):
 * the island closes as soon as it loses the focus, so handing it back at once turned every
 * brush past the panel's edge into an instant close, ahead of the close delay.
 */
export function useHoverFocus(mode: IslandMode, blocked: boolean, pickerOpen = false, releaseDelayMs = 0) {
  const isMac = usePlatformCapabilities().os === "macos";
  const [isHovering, setIsHovering] = useState(false);
  const [entered, setEntered] = useState(false);
  const stateRef = useRef({ mode, isHovering, entered });
  useEffect(() => {
    stateRef.current = { mode, isHovering, entered };
  }, [entered, isHovering, mode]);
  useEffect(() => {
    if (mode !== "expanded") setEntered(false);
    else if (isHovering) setEntered(true);
  }, [isHovering, mode]);

  useEffect(() => {
    let didCancel = false;
    let unlisten: (() => void) | null = null;
    void listenIslandHover(setIsHovering)
      .then((nextUnlisten) => {
        if (didCancel) nextUnlisten();
        else unlisten = nextUnlisten;
      })
      .catch(logFocusError);
    return () => {
      didCancel = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (isMac) {
      // On macOS the island stays a non-activating panel on hover/button clicks;
      // release focus immediately when collapsing or entering game-quiet mode.
      if (mode !== "expanded" || blocked) {
        void releaseIslandHoverFocus().catch(logFocusError);
      }
      return;
    }
    if (mode === "expanded" && pickerOpen) return;
    const action = hoverFocusAction({
      expanded: mode === "expanded",
      hovering: isHovering,
      entered: entered || isHovering,
      editing: isEditingText(),
      blocked,
      reading: document.querySelector(".message-notice") !== null,
      selecting: hasIslandSelection(),
    });
    if (action === "none") return;

    let cancelled = false;
    let timer: number | undefined;
    // The native side answers false while a mouse button is held (a drag in progress)
    // and the change waits until it is released.
    const run = (delayMs: number) => {
      timer = window.setTimeout(() => {
        if (mode === "expanded" && isIslandPickerOpen()) return;
        // A release deferred during a drag must see the selection made since it was queued.
        if (action === "release" && hasIslandSelection()) return;
        const call = action === "take" ? takeIslandHoverFocus() : releaseIslandHoverFocus();
        void call.catch(logFocusError).then((settled) => {
          if (!settled && !cancelled) run(HOVER_FOCUS_RETRY_MS);
        });
      }, delayMs);
    };
    run(action === "take"
      ? HOVER_FOCUS_DWELL_MS
      : mode === "expanded" ? Math.max(releaseDelayMs, HOVER_FOCUS_RELEASE_MIN_MS) : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [blocked, entered, isHovering, isMac, mode, pickerOpen, releaseDelayMs]);

  // On macOS, temporarily switch out of non-activating panel mode only when the user
  // starts editing a text field, then hand focus back as soon as editing ends.
  useEffect(() => {
    if (!isMac) return;
    const CONTROL_SELECTOR = "button, a, input, select, textarea, [contenteditable='true'], [role='button'], [role='combobox']";
    const isControl = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest(CONTROL_SELECTOR));
    const isEditableTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement && Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
    // On Safari/WKWebView clicking a button does not focus the button: activeElement drops to
    // body while the window keeps focus. Releasing the panel then would hand the app back to the
    // previous window and collapse the island before the click runs. Remember whether the press
    // started on a control inside the island so a focusout caused by that press does not release.
    let pointerKind: "control" | "blank" | null = null;
    let pointerResetTimer: number | undefined;
    const activateForInput = (target: EventTarget | null) => {
      if (blocked || !isEditableTarget(target)) return;
      void takeIslandHoverFocus().catch(logFocusError);
    };
    const handlePointerDown = (event: PointerEvent) => {
      pointerKind = isControl(event.target) ? "control" : "blank";
      if (pointerResetTimer !== undefined) window.clearTimeout(pointerResetTimer);
      pointerResetTimer = window.setTimeout(() => {
        pointerKind = null;
        pointerResetTimer = undefined;
      }, 5000);
      activateForInput(event.target);
    };
    const handleFocusIn = (event: FocusEvent) => activateForInput(event.target);
    const handleMacFocusOut = (event: FocusEvent) => {
      // Focus moving to a button/control inside the same island is still interacting with the
      // island, as is a page switch/autofocus while the window stays focused. Only a plain
      // click on a blank area, or the window itself losing focus, hands the focus back.
      const relatedControl = isControl(event.relatedTarget);
      const pointerAtFocusOut = pointerKind;
      window.setTimeout(() => {
        if (relatedControl) return;
        if (!isEditingText() && !isIslandPickerOpen() && !hasIslandSelection()) {
          if (document.hasFocus() && pointerAtFocusOut !== "blank") return;
          void releaseIslandHoverFocus().catch(logFocusError);
        }
      }, 0);
    };
    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("focusout", handleMacFocusOut);
    return () => {
      window.clearTimeout(pointerResetTimer);
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("focusout", handleMacFocusOut);
    };
  }, [blocked, isMac]);

  // A draft kept the focus when the cursor left; once its field loses focus while the
  // cursor is still away, hand the focus back without waiting for the island to close.
  useEffect(() => {
    if (isMac) return;
    const handleFocusOut = () => {
      window.setTimeout(() => {
        const { mode: currentMode, isHovering: hovering, entered: wasEntered } = stateRef.current;
        if (currentMode === "expanded" && wasEntered && !hovering && !isEditingText() && !isIslandPickerOpen() && !hasIslandSelection()) {
          void releaseIslandHoverFocus().catch(logFocusError);
        }
      }, 0);
    };
    window.addEventListener("focusout", handleFocusOut);
    return () => window.removeEventListener("focusout", handleFocusOut);
  }, [isMac]);
}
