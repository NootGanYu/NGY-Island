import { act, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { PluginAuthors } from "../../src/features/plugins/PluginAuthors";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const author = { name: "flyliu", url: "https://github.com/flyl1u" };
const live = new URLSearchParams(location.search).has("live");
const originalFetch = globalThis.fetch;
let requests = 0;
globalThis.fetch = async (input, options) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith("https://avatars.githubusercontent.com/")) return originalFetch(input, options);
  requests += 1;
  if (live) return originalFetch(input, options);
  if (url.includes("offline-example")) throw new Error("offline fixture");
  return new Response(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="10" fill="#639d7c"/></svg>'], { type: "image/svg+xml" }));
};

function Page() {
  const [visible, setVisible] = useState(true);
  return <>
    <button id="toggle" type="button" onClick={() => setVisible(!visible)}>Toggle market</button>
    {visible && <><PluginAuthors authors={[author]} label="Authors" /><PluginAuthors authors={[author]} label="Authors" /></>}
  </>;
}

const root = createRoot(document.getElementById("fixture")!);
const results = document.getElementById("results")!;
const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  results.textContent += `PASS ${message}\n`;
};
try {
  await act(async () => root.render(<StrictMode><Page /></StrictMode>));
  if (!live) {
    const names = () => [...document.querySelectorAll<HTMLElement>(".plugin-author__name")].map((el) => el.textContent);
    check(requests === 0 && !document.querySelector(".plugin-author__avatar") && names().join() === "flyliu,flyliu",
      "PluginAuthors renders compact text links without fetching or showing GitHub avatars");
    const toggle = () => act(async () => document.getElementById("toggle")!.click());
    await toggle();
    check(names().length === 0, "Leaving the market unmounts author links");
    await toggle();
    check(requests === 0 && names().length === 2, "Reentering renders author links without avatar network requests");
    document.documentElement.dataset.testResult = "passed";
  }
} catch (error) {
  results.textContent += `FAIL ${String(error)}`;
  document.documentElement.dataset.testResult = "failed";
}
