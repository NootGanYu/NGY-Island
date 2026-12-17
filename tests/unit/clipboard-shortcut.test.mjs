import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CLIPBOARD_SHORTCUT,
  MACOS_DEFAULT_CLIPBOARD_SHORTCUT,
  MACOS_DEFAULT_TRANSLATION_SHORTCUT,
  buildShortcutFromEvent,
  defaultClipboardShortcut,
  defaultTranslationShortcut,
  formatShortcutForPlatform,
  isShortcutCompatibleWithPlatform,
  matchesClipboardShortcut,
  normalizeClipboardShortcut,
  normalizeShortcutKeyLabel,
} from "../../src/features/clipboard/shortcut.ts";
import { findShortcutOwner, shortcutKey } from "../../src/windows/settings/shortcutConflicts.ts";
import { DEFAULT_CLIPBOARD_HISTORY, normalizeClipboardSettings } from "../../src/features/clipboard/settings.ts";
import { normalizeTranslationSettings } from "../../src/features/translation/storage.ts";
import {
  MACOS_V1_PLATFORM_CAPABILITIES,
  resetPlatformCapabilities,
  setPlatformCapabilities,
} from "../../src/lib/platformCapabilities.ts";

const key = (k, mods = {}) => ({ key: k, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

test("key labels are normalized for display", () => {
  assert.equal(normalizeShortcutKeyLabel("v"), "V");
  assert.equal(normalizeShortcutKeyLabel("Spacebar"), "Space");
  assert.equal(normalizeShortcutKeyLabel(" "), "Space");
  assert.equal(normalizeShortcutKeyLabel("Escape"), "Esc");
  assert.equal(normalizeShortcutKeyLabel("ArrowLeft"), "Left");
  assert.equal(normalizeShortcutKeyLabel("F5"), "F5");
});

test("shortcuts are built from key events in a fixed modifier order", () => {
  assert.equal(buildShortcutFromEvent(key("v", { ctrlKey: true, shiftKey: true })), "Ctrl+Shift+V");
  assert.equal(buildShortcutFromEvent(key("x", { metaKey: true, altKey: true, ctrlKey: true })), "Ctrl+Alt+Win+X");
  assert.equal(buildShortcutFromEvent(key(" ", { ctrlKey: true })), "Ctrl+Space", "the space key records as Space");
  assert.equal(buildShortcutFromEvent(key("x")), null, "a shortcut needs a modifier");
  assert.equal(buildShortcutFromEvent(key("Control", { ctrlKey: true })), null, "a lone modifier is not a shortcut");
});

test("shortcuts name the physical key, whatever Shift, the layout or an input method made of it", () => {
  assert.equal(buildShortcutFromEvent({ ...key("!", { ctrlKey: true, shiftKey: true }), code: "Digit1" }), "Ctrl+Shift+1");
  assert.equal(buildShortcutFromEvent({ ...key("Process", { ctrlKey: true, altKey: true }), code: "KeyT" }), "Ctrl+Alt+T");
  assert.equal(buildShortcutFromEvent({ ...key("?", { ctrlKey: true, shiftKey: true }), code: "Slash" }), "Ctrl+Shift+/");
  assert.equal(buildShortcutFromEvent({ ...key(" ", { altKey: true }), code: "Space" }), "Alt+Space");
  assert.equal(buildShortcutFromEvent({ ...key("F5", { ctrlKey: true }), code: "F5" }), "Ctrl+F5");
  assert.equal(buildShortcutFromEvent({ ...key("Process", { ctrlKey: true }), code: "" }), null, "an unknown key records nothing");
});

test("stored shortcuts are normalized, falling back to the default", () => {
  assert.equal(normalizeClipboardShortcut(" shift + control + v "), "Ctrl+Shift+V");
  assert.equal(normalizeClipboardShortcut("cmd+option+Space"), "Alt+Win+Space");
  assert.equal(normalizeClipboardShortcut("Ctrl+A+B"), "Ctrl+A");
  for (const value of [undefined, "", "   ", "V", "Ctrl+Shift"]) {
    assert.equal(normalizeClipboardShortcut(value), DEFAULT_CLIPBOARD_SHORTCUT, String(value));
  }
});

test("the shortcut matches key events except inside editable fields", () => {
  const saved = { HTMLElement: globalThis.HTMLElement, HTMLInputElement: globalThis.HTMLInputElement, HTMLTextAreaElement: globalThis.HTMLTextAreaElement, HTMLSelectElement: globalThis.HTMLSelectElement };
  class HTMLElement { isContentEditable = false; }
  class HTMLInputElement extends HTMLElement {}
  class HTMLTextAreaElement extends HTMLElement {}
  class HTMLSelectElement extends HTMLElement {}
  Object.assign(globalThis, { HTMLElement, HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement });
  try {
    const event = (target) => ({ ...key("x", { ctrlKey: true }), target });
    assert.equal(matchesClipboardShortcut(event(null), "Ctrl+X"), true);
    assert.equal(matchesClipboardShortcut(event(new HTMLElement()), "ctrl + x"), true);
    assert.equal(matchesClipboardShortcut(event(new HTMLElement()), "Ctrl+V"), false);
    assert.equal(matchesClipboardShortcut({ ...key(" ", { ctrlKey: true }), target: null }, "Ctrl+Space"), true);
    assert.equal(matchesClipboardShortcut(event(new HTMLInputElement()), "Ctrl+X"), false);
    assert.equal(matchesClipboardShortcut(event(new HTMLTextAreaElement()), "Ctrl+X"), false);
    const editable = new HTMLElement();
    editable.isContentEditable = true;
    assert.equal(matchesClipboardShortcut(event(editable), "Ctrl+X"), false);
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  }
});

test("clipboard settings clamp the item limit and normalize the shortcut", () => {
  const base = DEFAULT_CLIPBOARD_HISTORY.settings;
  assert.deepEqual(normalizeClipboardSettings(base), base);
  assert.equal(normalizeClipboardSettings({ ...base, maxItems: 2 }).maxItems, 5);
  assert.equal(normalizeClipboardSettings({ ...base, maxItems: 999 }).maxItems, 500);
  assert.equal(normalizeClipboardSettings({ ...base, maxItems: NaN }).maxItems, 30);
  assert.equal(normalizeClipboardSettings({ ...base, maxItems: 42.6 }).maxItems, 43);
  assert.equal(normalizeClipboardSettings({ ...base, shortcut: "alt+shift+c" }).shortcut, "Alt+Shift+C");
  assert.equal(normalizeClipboardSettings({ ...base, shortcutEnabled: undefined }).shortcutEnabled, true);
  assert.equal(normalizeClipboardSettings({ ...base, shortcutEnabled: false }).shortcutEnabled, false);
});

test("cross-platform shortcut formatting, meta aliases, defaults, and compatibility", () => {
  assert.equal(normalizeClipboardShortcut("Command+Option+Shift+V"), "Alt+Shift+Win+V");
  assert.equal(normalizeClipboardShortcut("⌘+⌥+V"), "Alt+Win+V");
  assert.equal(shortcutKey("Ctrl+Win+T"), shortcutKey("Control+Command+T"));
  assert.equal(shortcutKey("⌘+⌥+K"), shortcutKey("Win+Alt+K"));
  assert.equal(
    findShortcutOwner("Cmd+Shift+V", [{ id: "a", label: "Clip", shortcut: "Win+Shift+V" }], "b"),
    "Clip",
  );
  assert.equal(formatShortcutForPlatform("Ctrl+Alt+Win+X", "macos"), "⌃⌥⌘X");
  assert.equal(formatShortcutForPlatform("Ctrl+Shift+Esc", "macos"), "⌃⇧⎋");
  assert.equal(formatShortcutForPlatform("Ctrl+Alt+Win+X", "windows"), "Ctrl+Alt+Win+X");
  assert.equal(formatShortcutForPlatform("Not set", "macos"), "Not set");
  assert.equal(defaultClipboardShortcut("windows"), DEFAULT_CLIPBOARD_SHORTCUT);
  assert.equal(defaultClipboardShortcut("macos"), MACOS_DEFAULT_CLIPBOARD_SHORTCUT);
  assert.equal(defaultTranslationShortcut("macos"), MACOS_DEFAULT_TRANSLATION_SHORTCUT);
  assert.equal(isShortcutCompatibleWithPlatform("Alt+C", "macos"), false);
  assert.equal(isShortcutCompatibleWithPlatform("Cmd+Space", "macos"), false);
  assert.equal(isShortcutCompatibleWithPlatform("Ctrl+Alt+V", "macos"), true);
  assert.equal(isShortcutCompatibleWithPlatform("Alt+C", "windows"), true);
  assert.equal(isShortcutCompatibleWithPlatform("Win+L", "windows"), false);
});

test("clipboard and translation fallbacks respect active platform capabilities", () => {
  setPlatformCapabilities(MACOS_V1_PLATFORM_CAPABILITIES);
  try {
    const clip = normalizeClipboardSettings({ ...DEFAULT_CLIPBOARD_HISTORY.settings, shortcut: "" });
    assert.equal(clip.shortcut, MACOS_DEFAULT_CLIPBOARD_SHORTCUT);
    assert.equal(normalizeTranslationSettings(null).shortcut, MACOS_DEFAULT_TRANSLATION_SHORTCUT);
    assert.equal(normalizeTranslationSettings({ shortcut: "Alt+Space" }).shortcut, MACOS_DEFAULT_TRANSLATION_SHORTCUT);
    assert.equal(normalizeTranslationSettings({ shortcut: "Ctrl+Shift+T" }).shortcut, "Ctrl+Shift+T");
  } finally {
    resetPlatformCapabilities();
  }
});
