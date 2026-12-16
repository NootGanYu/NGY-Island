use std::collections::BTreeMap;
use serde::{Deserialize, Serialize};
use super::data::TransferFiles;
use crate::legacy_migration;

pub(super) const MAX_BACKUP_BYTES: usize = 256 * 1024 * 1024;

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct Backup {
    pub app: String,
    pub format_version: u32,
    pub exported_at: String,
    pub app_version: String,
    pub local_storage: BTreeMap<String, String>,
    pub files: TransferFiles,
}

pub(super) fn storage_key(key: &str) -> bool {
    key.starts_with("fly-island-") && !matches!(
        key,
        "fly-island-position"
            | "fly-island-settings-focus"
            | "fly-island-position-reset"
            | "fly-island-panel-preview"
            | "fly-island-first-launch-defaults-v1"
            | "fly-island-music-page-style-v1"
    )
}

impl Backup {
    pub(super) fn parse(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > MAX_BACKUP_BYTES { return Err("configTransfer:tooLarge".into()); }
        let mut value: serde_json::Value = serde_json::from_slice(bytes).map_err(|_| "configTransfer:invalidJson")?;
        legacy_migration::normalize_legacy_backup_value(&mut value);
        if value.get("app").and_then(|v| v.as_str()) != Some("fly-island") { return Err("configTransfer:wrongApp".into()); }
        if value.get("formatVersion").and_then(|v| v.as_u64()) != Some(1) { return Err("configTransfer:unsupportedVersion".into()); }
        let backup: Self = serde_json::from_value(value).map_err(|e| format!("configTransfer:invalidStructure: {e}"))?;
        backup.validate()?;
        Ok(backup)
    }

    pub(super) fn normalize_legacy(self) -> Result<Self, String> {
        let mut value = serde_json::to_value(self).map_err(|e| format!("configTransfer:invalidStructure: {e}"))?;
        legacy_migration::normalize_legacy_backup_value(&mut value);
        serde_json::from_value(value).map_err(|e| format!("configTransfer:invalidStructure: {e}"))
    }

    pub(super) fn validate(&self) -> Result<(), String> {
        if self.app != "fly-island" { return Err("configTransfer:wrongApp".into()); }
        if self.format_version != 1 { return Err("configTransfer:unsupportedVersion".into()); }
        if self.exported_at.len() < 20 || self.exported_at.len() > 64 || self.app_version.is_empty()
            || self.app_version.len() > 100 || self.local_storage.len() > 10000
            || self.local_storage.keys().any(|key| key.len() > 512) {
            return Err("configTransfer:invalidStructure".into());
        }
        self.files.validate().map_err(|e| format!("configTransfer:invalidStructure: {e}"))
    }

    pub(super) fn incompatible_shortcut_warnings(&self, target_os: &str) -> Vec<String> {
        let mut shortcuts = Vec::new();
        if let Some(shortcut) = self.files.clipboard.enabled_shortcut() {
            shortcuts.push(shortcut.to_owned());
        }
        if let Some(raw) = self.local_storage.get("fly-island-translation-settings") {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(raw) {
                let enabled = value.get("shortcutEnabled").and_then(|v| v.as_bool()).unwrap_or(true);
                if enabled {
                    if let Some(s) = value.get("shortcut").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
                        shortcuts.push(s.to_owned());
                    }
                }
            }
        }
        if target_os == "windows" {
            if let Some(raw) = self.local_storage.get("fly-island-music-shortcuts") {
                if let Ok(value) = serde_json::from_str::<serde_json::Value>(raw) {
                    for field in ["playPause", "previous", "next"] {
                        if let Some(s) = value.get(field).and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
                            shortcuts.push(s.to_owned());
                        }
                    }
                }
            }
        }
        let mut seen = std::collections::HashSet::new();
        let mut flagged = Vec::new();
        for raw in shortcuts {
            let Some((canonical, is_compatible)) = inspect_shortcut_for_os(&raw, target_os) else {
                flagged.push(raw);
                continue;
            };
            if !is_compatible || !seen.insert(canonical) {
                flagged.push(raw);
            }
        }
        if flagged.is_empty() {
            Vec::new()
        } else {
            vec![format!("configTransfer:shortcutNeedsRerecord: {}", flagged.join(", "))]
        }
    }
}

fn inspect_shortcut_for_os(shortcut: &str, target_os: &str) -> Option<(String, bool)> {
    let mut ctrl = false;
    let mut alt = false;
    let mut shift = false;
    let mut meta = false;
    let mut key = String::new();
    for part in shortcut.split('+').map(str::trim).filter(|p| !p.is_empty()) {
        match part.to_ascii_lowercase().as_str() {
            "ctrl" | "control" | "⌃" => ctrl = true,
            "alt" | "option" | "opt" | "⌥" => alt = true,
            "shift" | "⇧" => shift = true,
            "win" | "windows" | "meta" | "cmd" | "command" | "super" | "⌘" => meta = true,
            _ if key.is_empty() => key = part.to_ascii_uppercase(),
            _ => return None,
        }
    }
    if key.is_empty() || !(ctrl || alt || shift || meta) {
        return None;
    }
    let mut parts = Vec::new();
    if ctrl { parts.push("Ctrl"); }
    if alt { parts.push("Alt"); }
    if shift { parts.push("Shift"); }
    if meta { parts.push("Meta"); }
    let canonical = format!("{}+{}", parts.join("+"), key);
    let compatible = if target_os == "macos" {
        let reserved = matches!(
            canonical.as_str(),
            "Meta+SPACE" | "Meta+TAB" | "Meta+Q" | "Meta+H" | "Meta+M" | "Meta+W"
        );
        let alt_only_char = alt && !ctrl && !shift && !meta && key.len() == 1 && key.bytes().all(|b| b.is_ascii_alphanumeric());
        !reserved && !alt_only_char
    } else {
        !matches!(
            canonical.as_str(),
            "Meta+L" | "Meta+D" | "Meta+TAB" | "Alt+TAB" | "Alt+F4"
        )
    };
    Some((canonical, compatible))
}
