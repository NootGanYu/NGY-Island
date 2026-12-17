// Runs before `pnpm tauri dev` starts the dev server. Another island instance blocks
// the dev build in two ways: the single-instance plugin makes the new process exit
// silently, and a running debug build locks the exe that cargo has to relink.
import { execFileSync } from "node:child_process";

const IS_WINDOWS = process.platform === "win32";
const IMAGE_NAMES = IS_WINDOWS ? ["ngy-island.exe"] : ["ngy-island"];
const EXIT_TIMEOUT_MS = 5_000;
const POLL_INTERVAL_MS = 100;

function runningImages() {
  return IMAGE_NAMES.filter((name) => {
    try {
      if (IS_WINDOWS) {
        const output = execFileSync(
          "tasklist",
          ["/FI", `IMAGENAME eq ${name}`, "/FO", "CSV", "/NH"],
          { encoding: "latin1", windowsHide: true },
        );
        return output.toLowerCase().includes(`"${name}"`);
      }
      execFileSync("pgrep", ["-x", name], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  });
}

function terminateImages(names, force = false) {
  for (const name of names) {
    try {
      if (IS_WINDOWS) {
        execFileSync("taskkill", ["/F", "/IM", name], { stdio: "ignore", windowsHide: true });
      } else {
        execFileSync("pkill", [force ? "-KILL" : "-TERM", "-x", name], { stdio: "ignore" });
      }
    } catch {
      // The process may already be gone; the wait below reports anything left over.
    }
  }
}

const running = runningImages();

if (running.length > 0) {
  terminateImages(running, false);

  // The plugin mutex and the exe lock are released only after the process fully exits.
  const deadline = Date.now() + EXIT_TIMEOUT_MS;
  const forceAt = Date.now() + 1_500;
  let escalated = false;
  while (runningImages().length > 0 && Date.now() < deadline) {
    if (!IS_WINDOWS && !escalated && Date.now() >= forceAt) {
      escalated = true;
      terminateImages(runningImages(), true);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  const remaining = runningImages();
  if (remaining.length > 0) {
    console.warn(`Could not stop running island instance: ${remaining.join(", ")}`);
  } else {
    console.log(`Stopped running island instance: ${running.join(", ")}`);
  }
}
