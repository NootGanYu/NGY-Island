import { act } from "react";

/** Flush each batch separately so React can commit updates from observers and animation frames. */
export async function waitForLayout(ready: () => boolean, timeout = 3000) {
  const deadline = performance.now() + timeout;
  while (!ready()) {
    if (performance.now() >= deadline) return false;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });
  }
  return true;
}
