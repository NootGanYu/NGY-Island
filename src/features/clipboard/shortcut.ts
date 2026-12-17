import {
  DEFAULT_CLIPBOARD_SHORTCUT,
  DEFAULT_TRANSLATION_SHORTCUT,
  MACOS_DEFAULT_CLIPBOARD_SHORTCUT,
  MACOS_DEFAULT_TRANSLATION_SHORTCUT,
  defaultClipboardShortcut,
  defaultTranslationShortcut,
  formatShortcutForPlatform,
  normalizeClipboardShortcut,
  normalizeShortcutKeyLabel,
} from "../../utils/shortcutFormat.ts";

export {
  DEFAULT_CLIPBOARD_SHORTCUT,
  DEFAULT_TRANSLATION_SHORTCUT,
  MACOS_DEFAULT_CLIPBOARD_SHORTCUT,
  MACOS_DEFAULT_TRANSLATION_SHORTCUT,
  defaultClipboardShortcut,
  defaultTranslationShortcut,
  formatShortcutForPlatform,
  normalizeClipboardShortcut,
  normalizeShortcutKeyLabel,
};

export type ShortcutKeyboardEvent = Pick<
  KeyboardEvent,
  "altKey" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
> & { code?: string };

/** Punctuation keys by their physical position, named as the US layout prints them unshifted. */
const PUNCTUATION_CODES: Record<string, string> = {
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Comma: ",",
  Period: ".",
  Slash: "/",
};

/**
 * The key a shortcut names, read from the physical key when the event says which one:
 * `key` changes with Shift ("!" for Shift+1), the layout, and an input method
 * ("Process" while Chinese input is on), none of which a global hotkey sees.
 */
function shortcutKeyName(event: ShortcutKeyboardEvent) {
  const code = event.code ?? "";
  const letterOrDigit = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/.exec(code);
  if (letterOrDigit) return letterOrDigit[1] ?? letterOrDigit[2] ?? letterOrDigit[3];
  if (code in PUNCTUATION_CODES) return PUNCTUATION_CODES[code];
  if (code === "Space") return " ";
  return event.key;
}

export const MODIFIER_KEY_NAMES = new Set([
  "Alt",
  "AltGraph",
  "Control",
  "Meta",
  "Shift",
]);

export function buildShortcutFromEvent(event: ShortcutKeyboardEvent) {
  if (MODIFIER_KEY_NAMES.has(event.key)) {
    return null;
  }

  const parts: string[] = [];

  if (event.ctrlKey) {
    parts.push("Ctrl");
  }

  if (event.altKey) {
    parts.push("Alt");
  }

  if (event.shiftKey) {
    parts.push("Shift");
  }

  if (event.metaKey) {
    parts.push("Win");
  }

  if (parts.length === 0) {
    return null;
  }

  const key = shortcutKeyName(event);
  if (key === "Process" || key === "Unidentified" || key === "Dead") {
    return null;
  }

  parts.push(normalizeShortcutKeyLabel(key));
  return parts.join("+");
}

export function matchesClipboardShortcut(
  event: KeyboardEvent,
  shortcut: string | undefined,
) {
  if (isEditableTarget(event.target)) {
    return false;
  }

  return (
    buildShortcutFromEvent(event) === normalizeClipboardShortcut(shortcut)
  );
}

export function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

const MACOS_RESERVED_SHORTCUTS = new Set([
  "Win+Space",
  "Win+Tab",
  "Win+Q",
  "Win+H",
  "Win+M",
  "Win+W",
]);

const WINDOWS_RESERVED_SHORTCUTS = new Set([
  "Win+L",
  "Win+D",
  "Win+Tab",
  "Alt+Tab",
  "Alt+F4",
]);

/** Whether a shortcut is safe and supported on the target OS without colliding with system reservations. */
export function isShortcutCompatibleWithPlatform(shortcut: string, os = "windows"): boolean {
  const normalized = normalizeClipboardShortcut(shortcut, "");
  if (!normalized) return false;
  if (os === "macos") {
    if (MACOS_RESERVED_SHORTCUTS.has(normalized)) return false;
    const parts = normalized.split("+");
    const key = parts.pop() ?? "";
    const mods = new Set(parts);
    // Pure Option+letter/digit types special characters on macOS and breaks text entry.
    if (mods.size === 1 && mods.has("Alt") && /^[A-Z0-9]$/.test(key)) return false;
    return true;
  }
  return !WINDOWS_RESERVED_SHORTCUTS.has(normalized);
}
