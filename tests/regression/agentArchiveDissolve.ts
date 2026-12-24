import { act } from "react";
import type { SessionRemoval } from "../../src/features/agent-status/useHiddenSessions";
import "../../src/windows/island/IslandShell.css";
import { waitForLayout } from "./waitForLayout";

export async function checkArchiveDissolve(
  render: (remove: SessionRemoval["remove"]) => Promise<void>,
  check: (condition: unknown, label: string) => void,
) {
  const removed: string[] = [];
  const particles: Animation[] = [];
  let folded = false;
  let particleStates: string[] = [];
  await render((session) => {
    folded = document.querySelector<HTMLElement>(".agent-dissolving")?.offsetHeight === 0;
    particleStates = particles.map((animation) => animation.playState);
    removed.push(session.sessionId);
  });
  const archive = () => act(async () => document.querySelector<HTMLButtonElement>(".agent-session__archive")!.click());
  await archive();
  const dust = document.querySelector(".agent-dissolving > .agent-dissolve__dust");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    check(!dust && removed.join() === "a", "减少动态效果时跳过粒子，立即归档目标会话");
    return;
  }
  check(dust && removed.length === 0, "选了粒子消散时，归档的卡片先化成粒子，还没从列表移除");
  // Slow only the particles. The fold and JS timers still run at normal speed.
  particles.push(...dust!.getAnimations());
  for (const animation of particles) animation.playbackRate = 0.5;
  check(await waitForLayout(() => removed.length > 0 && !document.querySelector(".agent-dissolving")), "归档后清理粒子效果");
  check(particleStates.length > 0 && particleStates.every((state) => state === "finished") && folded && removed.join() === "a",
    `粒子散完、收起后才移除这个会话（粒子状态 ${particleStates.join(", ")}）`);

  // The panel stays mounted when the island retracts. Its hidden animations normally pause.
  await archive();
  const panel = document.getElementById("fixture")!;
  const interrupted = panel.querySelector(".agent-dissolve__dust")!.getAnimations();
  document.body.classList.add("island--collapsed");
  panel.classList.add("island__expanded");
  try {
    check(await waitForLayout(() => removed.join() === "a,a" && !document.querySelector(".agent-dissolving")),
      `归档中收起小岛仍完成一次归档并清理效果（${interrupted.map((animation) => animation.playState).join(", ")}）`);
  } finally {
    panel.classList.remove("island__expanded");
    document.body.classList.remove("island--collapsed");
  }
}
