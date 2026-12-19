import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as hoverFocus from "../../src/windows/island/hoverFocus.ts";

const source = ts.transpileModule(
  readFileSync(new URL("../../src/windows/island/useHoverFocus.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

class FakeElement {
  constructor(role = "div") {
    this.role = role;
  }
  closest(selector) {
    if (selector.includes("contenteditable") && selector.startsWith("input")) {
      return this.role === "input" ? this : null;
    }
    if (selector.includes("button") && this.role === "button") return this;
    return null;
  }
}

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

function mount(initial = { mode: "expanded", blocked: false, pickerOpen: false, releaseDelayMs: 0 }, releaseResults = []) {
  let args = initial;
  let now = 0;
  let sequence = 0;
  let cursor = 0;
  let dirty = false;
  let focused = true;
  let editing = false;
  let pickerOpen = initial.pickerOpen;
  let releaseQueue = [...releaseResults];
  const calls = { release: 0, take: 0 };
  const slots = [];
  const timers = new Map();
  let pending = [];
  const listeners = new Map();
  const window = {
    setTimeout(callback, delay = 0) {
      const id = ++sequence;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    addEventListener(type, listener, capture = false) {
      const useCapture = typeof capture === "boolean" ? capture : Boolean(capture?.capture);
      const list = listeners.get(type) ?? [];
      if (!list.some((entry) => entry.listener === listener && entry.capture === useCapture)) {
        list.push({ listener, capture: useCapture });
      }
      listeners.set(type, list);
    },
    removeEventListener(type, listener, capture = false) {
      const useCapture = typeof capture === "boolean" ? capture : Boolean(capture?.capture);
      const list = listeners.get(type) ?? [];
      listeners.set(type, list.filter((entry) => !(entry.listener === listener && entry.capture === useCapture)));
    },
    getSelection() {
      return null;
    },
  };
  const document = {
    hasFocus: () => focused,
    querySelector: () => null,
    get activeElement() {
      return editing ? new FakeElement("input") : null;
    },
  };
  const react = {
    useState(initialValue) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initialValue;
      return [slots[index], (next) => {
        const updated = typeof next === "function" ? next(slots[index]) : next;
        if (!Object.is(updated, slots[index])) {
          slots[index] = updated;
          dirty = true;
        }
      }];
    },
    useRef(initialValue) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initialValue };
      return slots[index];
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const previous = slots[index];
      if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) {
        pending.push(() => {
          previous?.cleanup?.();
          slots[index] = { deps, cleanup: effect() };
        });
      }
    },
  };
  const api = {
    listenIslandHover: () => Promise.resolve(() => {}),
    takeIslandHoverFocus: () => {
      calls.take++;
      return Promise.resolve(true);
    },
    releaseIslandHoverFocus: () => {
      calls.release++;
      const next = releaseQueue.length ? releaseQueue.shift() : true;
      return Promise.resolve(next);
    },
  };
  const modules = {
    react,
    "../../lib/usePlatformCapabilities": { usePlatformCapabilities: () => ({ os: "macos" }) },
    "./api": api,
    "./hoverFocus": hoverFocus,
    "./useHoverExpand": { isEditingText: () => editing },
    "../../lib/islandPicker": { isIslandPickerOpen: () => pickerOpen },
  };
  const exports = {};
  runInNewContext(source, {
    exports,
    require: (path) => modules[path],
    window,
    document,
    Element: FakeElement,
    HTMLElement: FakeElement,
    console,
  });
  function render(nextArgs = args) {
    args = nextArgs;
    do {
      dirty = false;
      cursor = 0;
      pending = [];
      exports.useHoverFocus(args.mode, args.blocked, args.pickerOpen, args.releaseDelayMs);
      pending.forEach((commit) => commit());
    } while (dirty);
  }
  render();
  return {
    render,
    calls,
    setFocused(value) {
      focused = value;
    },
    setEditing(value) {
      editing = value;
    },
    setPickerOpen(value) {
      pickerOpen = value;
    },
    fire(type, event = {}) {
      for (const { listener } of listeners.get(type) ?? []) listener({ type, ...event });
    },
    tick(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...timers]
          .filter(([id, timer]) => timer && timer.at <= end)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!next) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
        render();
      }
      now = end;
    },
    get timerCount() {
      return timers.size;
    },
    unmount() {
      slots.forEach((slot) => slot?.cleanup?.());
    },
  };
}

test("a click on a non-button clickable inside the focused island keeps macOS focus", async () => {
  const app = mount();
  await flush();
  // A plain div/span with a click handler is not in the old control selector list.
  app.fire("pointerdown", { target: new FakeElement("div") });
  app.fire("focusout", { relatedTarget: null });
  app.tick(0);
  await flush();
  assert.equal(app.calls.release, 0);
  app.unmount();
});

test("macOS focusout retries a release deferred while the mouse button is held", async () => {
  const app = mount({ mode: "expanded", blocked: false, pickerOpen: false, releaseDelayMs: 0 }, [false, true]);
  await flush();
  app.setFocused(false);
  app.fire("focusout", { relatedTarget: null });
  app.tick(0);
  await flush();
  assert.equal(app.calls.release, 1);
  app.tick(hoverFocus.HOVER_FOCUS_RETRY_MS);
  await flush();
  assert.equal(app.calls.release, 2);
  app.tick(hoverFocus.HOVER_FOCUS_RETRY_MS * 4);
  await flush();
  assert.equal(app.calls.release, 2);
  app.unmount();
});

test("macOS collapse retries a deferred focus release until it settles", async () => {
  const app = mount({ mode: "collapsed", blocked: false, pickerOpen: false, releaseDelayMs: 0 }, [false, false, true]);
  await flush();
  assert.equal(app.calls.release, 1);
  app.tick(hoverFocus.HOVER_FOCUS_RETRY_MS);
  await flush();
  assert.equal(app.calls.release, 2);
  app.tick(hoverFocus.HOVER_FOCUS_RETRY_MS);
  await flush();
  assert.equal(app.calls.release, 3);
  app.tick(hoverFocus.HOVER_FOCUS_RETRY_MS * 4);
  await flush();
  assert.equal(app.calls.release, 3);
  assert.equal(app.timerCount, 0);
  app.unmount();
});

test("reopening the island cancels a pending macOS focus release retry", async () => {
  const app = mount({ mode: "collapsed", blocked: false, pickerOpen: false, releaseDelayMs: 0 }, [false]);
  await flush();
  assert.equal(app.calls.release, 1);
  app.render({ mode: "expanded", blocked: false, pickerOpen: false, releaseDelayMs: 0 });
  app.tick(hoverFocus.HOVER_FOCUS_RETRY_MS * 4);
  await flush();
  assert.equal(app.calls.release, 1);
  app.unmount();
});
