import type { SettingsTodoSyncText } from "../../i18n/sections/settings/todoSync";

export function errorCodeOf(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return message.startsWith("todo-sync:") ? message : "todo-sync:response";
}

export function syncErrorText(code: string, text: SettingsTodoSyncText) {
  const normalized = code.startsWith("todo-sync:") ? code.slice("todo-sync:".length) : code;
  switch (normalized) {
    case "network":
    case "timeout":
      return text.errorNetwork;
    case "invalid_credentials":
      return text.errorCredentials;
    case "invalid_invite":
    case "registration_closed":
      return text.errorInvite;
    case "email_taken":
      return text.errorEmailTaken;
    case "unauthorized":
    case "not_signed_in":
      return text.errorUnauthorized;
    case "payload_too_large":
      return text.errorPayloadTooLarge;
    case "version":
      return text.errorVersion;
    case "no_saved_account":
      return text.noSavedAccount;
    case "credential_access":
      return text.errorCredential;
    case "storage":
      return text.errorStorage;
    case "conflict":
      return text.errorConflict;
    case "manual_quota_limit":
      return text.errorManualQuotaLimit;
    case "invalid_url":
      return text.errorInvalidUrl;
    case "upgrade_required":
      return text.errorUpgradeRequired;
    case "mobile_disabled":
      return text.errorMobileDisabled;
    case "v2_sync_required":
      return text.errorV2SyncRequired;
    case "rate_limited":
      return text.errorRateLimited;
    default:
      return text.errorGeneric;
  }
}
