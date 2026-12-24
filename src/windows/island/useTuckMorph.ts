import { useEffect, useState, type RefObject } from "react";
import type { TuckStyle } from "../../features/appearance/types";

// Usual minimum for the 380ms closing spring (IslandTuckStyle.css).
const TUCK_MORPH_MS = 400;
// Longer than the 560ms opening spring (IslandShell.css), so the class outlives the motion it carries.
const UNTUCK_MORPH_MS = 600;

/**
 * The classes that shape a line or hidden tuck (IslandTuckStyle.css). Leaving a tuck keeps
 * `island--untuck-<style>` on for the opening spring, and entering a tuck keeps
 * `island--tucking-<style>` on for the closing spring so shouldered islands can retract
 * smoothly before dropping their clip path once settled.
 */
export function useTuckMorph(isTucked: boolean, tuckStyle: TuckStyle, islandRef: RefObject<HTMLElement | null>): string {
  const [tucking, setTucking] = useState<TuckStyle | null>(null);
  const [untucking, setUntucking] = useState<TuckStyle | null>(null);
  const [previous, setPrevious] = useState({ isTucked, tuckStyle });
  if (previous.isTucked !== isTucked || previous.tuckStyle !== tuckStyle) {
    // Set during render, so the class arrives in the same frame the tuck class changes.
    setTucking(isTucked && tuckStyle !== "edge" ? tuckStyle : null);
    setUntucking(previous.isTucked && !isTucked && previous.tuckStyle !== "edge" ? previous.tuckStyle : null);
    setPrevious({ isTucked, tuckStyle });
  }

  useEffect(() => {
    if (!tucking) return;
    let cancelled = false;
    const settle = () => {
      if (cancelled) return;
      // A late first paint can put the closing spring behind the timer. Keep breathing
      // and clip-path changes off until the island's own transitions have settled.
      const transitions = islandRef.current?.getAnimations().filter((animation) =>
        animation instanceof CSSTransition && animation.playState === "running");
      if (transitions?.length) {
        void Promise.allSettled(transitions.map((animation) => animation.finished)).then(settle);
      } else {
        setTucking(null);
      }
    };
    const timer = window.setTimeout(settle, TUCK_MORPH_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tucking, islandRef]);

  useEffect(() => {
    if (!untucking) return;
    const timer = window.setTimeout(() => setUntucking(null), UNTUCK_MORPH_MS);
    return () => window.clearTimeout(timer);
  }, [untucking]);

  if (isTucked) {
    return tucking ? `island--tuck-${tuckStyle} island--tucking-${tucking}` : `island--tuck-${tuckStyle}`;
  }
  return untucking ? `island--untuck-${untucking}` : "";
}
