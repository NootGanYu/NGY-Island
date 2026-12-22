//! Only explicit backup imports retain upstream compatibility. The fork never migrates
//! another application's data, credentials, startup entries or agent configuration.
use crate::platform::credentials::{Entry, Error as KeyringError};
use serde_json::Value;
use std::{fs, path::PathBuf};

const IDENTIFIER: &str = "com.ngyisland.shell.dev";
const OLD_BACKUP_APP_NAMES: [&str; 2] = ["focusd", "focusd-island"];
const OLD_STORAGE_PREFIX: &str = "focusd-island-";
const NEW_STORAGE_PREFIX: &str = "fly-island-";

pub(crate) fn env(name: &str) -> Option<String> {
    std::env::var(name).ok()
}

pub(crate) fn remove_hook_files_everywhere() {
    use crate::agent_status::{
        AGENT_APPROVAL_SCRIPT_FILE_NAME, AGENT_RUNNING_SCRIPT_FILE_NAME,
        AGENT_SESSION_SCRIPT_FILE_NAME, AGENT_STATUS_SCRIPT_FILE_NAME,
    };
    for root in ["APPDATA", "LOCALAPPDATA"].into_iter().filter_map(std::env::var_os) {
        let directory = PathBuf::from(root).join(IDENTIFIER);
        for name in [AGENT_APPROVAL_SCRIPT_FILE_NAME, AGENT_RUNNING_SCRIPT_FILE_NAME,
            AGENT_SESSION_SCRIPT_FILE_NAME, AGENT_STATUS_SCRIPT_FILE_NAME] {
            let _ = fs::remove_file(directory.join(name));
        }
    }
}

/// Normalizes a legacy configuration backup before the normal validator sees it.
/// New keys win when a backup contains both generations.
pub(crate) fn normalize_legacy_backup_value(value: &mut Value) {
    let Some(object) = value.as_object_mut() else {
        return;
    };
    if object.get("app").and_then(Value::as_str).is_some_and(is_legacy_backup_app) {
        object.insert("app".into(), Value::String("fly-island".into()));
    }
    let Some(Value::Object(storage)) = object.get_mut("localStorage") else {
        return;
    };
    let legacy_keys: Vec<String> = storage
        .keys()
        .filter(|key| key.starts_with(OLD_STORAGE_PREFIX))
        .cloned()
        .collect();
    for legacy_key in legacy_keys {
        let current_key = format!("{NEW_STORAGE_PREFIX}{}", &legacy_key[OLD_STORAGE_PREFIX.len()..]);
        if let Some(value) = storage.remove(&legacy_key) {
            storage.entry(current_key).or_insert(value);
        }
    }
}

fn is_legacy_backup_app(value: &str) -> bool {
    OLD_BACKUP_APP_NAMES.contains(&value)
}

pub(crate) fn contains_managed_hook_signature(text: &str) -> bool {
    text.contains(crate::agent_status::FLY_ISLAND_AGENT_HOOK_SIGNATURE)
}

pub(crate) fn value_contains_managed_hook_signature(value: &Value) -> bool {
    match value {
        Value::String(text) => contains_managed_hook_signature(text),
        Value::Array(values) => values.iter().any(value_contains_managed_hook_signature),
        Value::Object(values) => values.values().any(value_contains_managed_hook_signature),
        Value::Null | Value::Bool(_) | Value::Number(_) => false,
    }
}

pub(crate) fn read_credential(service: &str, account: &str) -> Result<Option<String>, KeyringError> {
    optional(Entry::new(service, account)?.get_password())
}

pub(crate) fn read_secret_bytes(service: &str, account: &str) -> Result<Option<Vec<u8>>, KeyringError> {
    optional(Entry::new(service, account)?.get_secret())
}

pub(crate) fn delete_credential(service: &str, account: &str) -> Result<(), KeyringError> {
    optional(Entry::new(service, account)?.delete_credential()).map(|_| ())
}

fn optional<T>(result: Result<T, KeyringError>) -> Result<Option<T>, KeyringError> {
    match result {
        Ok(value) => Ok(Some(value)),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fork_is_separate_from_upstream() {
        let config: Value = serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        assert_eq!(env!("CARGO_PKG_NAME"), "ngy-island");
        assert_eq!(config["productName"], env!("CARGO_PKG_NAME"));
        assert_eq!(config["identifier"], IDENTIFIER);
        let endpoints = config["plugins"]["updater"]["endpoints"]
            .as_array()
            .expect("updater endpoints array");
        assert!(!endpoints.is_empty());
        assert!(endpoints.iter().all(|url| {
            url.as_str().is_some_and(|value| {
                value.contains("NootGanYu/NGY-Island/releases/") && !value.contains("flyl1u/fly-island")
            })
        }));
        assert!(!contains_managed_hook_signature("fly-island-agent-status.ps1"));
        assert!(contains_managed_hook_signature("ngy-island-agent-status.ps1"));
    }

    #[test]
    fn legacy_backup_identity_and_keys_are_normalized_without_overwriting_new_values() {
        let mut value = serde_json::json!({
            "app": OLD_BACKUP_APP_NAMES[1],
            "localStorage": serde_json::json!({
                "fly-island-settings": "new"
            })
        });
        value["localStorage"][format!("{OLD_STORAGE_PREFIX}settings")] = serde_json::json!("old");
        normalize_legacy_backup_value(&mut value);
        assert_eq!(value["app"], "fly-island");
        assert_eq!(value["localStorage"]["fly-island-settings"], "new");
        assert!(value["localStorage"].get(format!("{OLD_STORAGE_PREFIX}settings")).is_none());
    }

}
