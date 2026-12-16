import type { SettingsConfigTransferText } from "../../i18n/sections/settings/configTransfer";
import { BackupError } from "./format.ts";

export function transferError(error: unknown, text: SettingsConfigTransferText): string {
  const message = error instanceof Error ? error.message : String(error);
  const stripped = message.replace(/^configTransfer:/, "");
  const sep = stripped.indexOf(":");
  const code = error instanceof BackupError ? error.code : (sep >= 0 ? stripped.slice(0, sep) : stripped);
  const detail = sep >= 0 ? stripped.slice(sep + 1).trim() : "";
  if (code === "shortcutNeedsRerecord") return text.shortcutNeedsRerecord(detail);
  const known = ["invalidJson", "wrongApp", "unsupportedVersion", "invalidStructure", "tooLarge", "storageUnavailable", "storageRollbackFailed"] as const;
  const match = known.find((key) => key === code);
  return match ? text[match] : `${text.failed}${message}`;
}
