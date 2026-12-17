export const DEFAULT_CLIPBOARD_SHORTCUT = "Ctrl+Shift+W";
export const MACOS_DEFAULT_CLIPBOARD_SHORTCUT = "Ctrl+Alt+V";
export const DEFAULT_TRANSLATION_SHORTCUT = "Ctrl+Shift+F";
export const MACOS_DEFAULT_TRANSLATION_SHORTCUT = "Ctrl+Alt+F";

export function defaultClipboardShortcut(os = "windows") {
  return os === "macos" ? MACOS_DEFAULT_CLIPBOARD_SHORTCUT : DEFAULT_CLIPBOARD_SHORTCUT;
}

export function defaultTranslationShortcut(os = "windows") {
  return os === "macos" ? MACOS_DEFAULT_TRANSLATION_SHORTCUT : DEFAULT_TRANSLATION_SHORTCUT;
}

export function normalizeShortcutKeyLabel(key: string) {
  // The space key is a single character too; check it before the letter case.
  if (key === " " || key === "Spacebar") {
    return "Space";
  }

  if (key.length === 1) {
    return key.toUpperCase();
  }

  switch (key) {
    case "Escape":
      return "Esc";
    case "ArrowUp":
      return "Up";
    case "ArrowDown":
      return "Down";
    case "ArrowLeft":
      return "Left";
    case "ArrowRight":
      return "Right";
    default:
      return key;
  }
}

export function normalizeClipboardShortcut(shortcut: string | undefined, fallback = DEFAULT_CLIPBOARD_SHORTCUT) {
  const text = shortcut?.trim();

  if (!text) {
    return fallback;
  }

  const parts = text
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  const modifiers = new Set<string>();
  let keyLabel = "";

  for (const part of parts) {
    const normalized = part.toLowerCase();

    if (normalized === "ctrl" || normalized === "control" || normalized === "⌃") {
      modifiers.add("Ctrl");
    } else if (normalized === "alt" || normalized === "option" || normalized === "opt" || normalized === "⌥") {
      modifiers.add("Alt");
    } else if (normalized === "shift" || normalized === "⇧") {
      modifiers.add("Shift");
    } else if (
      normalized === "win" ||
      normalized === "windows" ||
      normalized === "meta" ||
      normalized === "cmd" ||
      normalized === "command" ||
      normalized === "super" ||
      normalized === "⌘"
    ) {
      modifiers.add("Win");
    } else if (!keyLabel) {
      keyLabel = normalizeShortcutKeyLabel(part);
    }
  }

  if (!keyLabel || modifiers.size === 0) {
    return fallback;
  }

  return ["Ctrl", "Alt", "Shift", "Win"]
    .filter((modifier) => modifiers.has(modifier))
    .concat(keyLabel)
    .join("+");
}

const MACOS_KEY_SYMBOLS: Record<string, string> = {
  Esc: "⎋",
  Up: "↑",
  Down: "↓",
  Left: "←",
  Right: "→",
};

const MACOS_MODIFIER_SYMBOLS: Record<string, string> = {
  Ctrl: "⌃",
  Alt: "⌥",
  Shift: "⇧",
  Win: "⌘",
};

/** Formats a stored shortcut for display on the active OS (Mac symbols on macOS, text on Windows). */
export function formatShortcutForPlatform(shortcut: string, os = "windows"): string {
  const normalized = normalizeClipboardShortcut(shortcut, "");
  if (!normalized) return shortcut;
  if (os !== "macos") return normalized;
  const parts = normalized.split("+");
  const key = parts.pop() ?? "";
  const formattedKey = MACOS_KEY_SYMBOLS[key] ?? key;
  const symbols = parts.map((part) => MACOS_MODIFIER_SYMBOLS[part] ?? part).join("");
  return `${symbols}${formattedKey}`;
}
