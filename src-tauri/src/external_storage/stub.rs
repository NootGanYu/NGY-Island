//! Safe non-Windows fallback for External Storage plugin (Tier C).

use serde_json::{json, Value};
use std::collections::HashMap;

const UNSUPPORTED: &str = "External storage panel is only supported on Windows.";

pub(crate) fn shutdown() {}

#[tauri::command]
pub(crate) fn external_storage_start_monitor() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub(crate) async fn external_storage_stop_monitor() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub(crate) async fn external_storage_list_devices() -> Result<Value, String> {
    Ok(json!({ "devices": [] }))
}

#[tauri::command]
pub(crate) async fn external_storage_eject_device() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn external_storage_list_entries() -> Result<Vec<Value>, String> {
    Ok(Vec::new())
}

#[tauri::command]
pub(crate) async fn external_storage_rename_entry() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn external_storage_copy_entries() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn external_storage_delete_entries() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn external_storage_file_icons() -> HashMap<String, String> {
    HashMap::new()
}

#[tauri::command]
pub(crate) async fn external_storage_plan_paste() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn external_storage_paste_entries() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn external_storage_clipboard_state() -> Value {
    json!({ "count": 0, "cut": false })
}

#[tauri::command]
pub(crate) async fn external_storage_open_entry() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn external_storage_reveal_entry() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn external_storage_start_drag() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::external_storage::external_storage_start_monitor,
            crate::external_storage::external_storage_stop_monitor,
            crate::external_storage::external_storage_list_devices,
            crate::external_storage::external_storage_eject_device,
            crate::external_storage::external_storage_list_entries,
            crate::external_storage::external_storage_rename_entry,
            crate::external_storage::external_storage_copy_entries,
            crate::external_storage::external_storage_delete_entries,
            crate::external_storage::external_storage_file_icons,
            crate::external_storage::external_storage_paste_entries,
            crate::external_storage::external_storage_plan_paste,
            crate::external_storage::external_storage_clipboard_state,
            crate::external_storage::external_storage_open_entry,
            crate::external_storage::external_storage_reveal_entry,
            crate::external_storage::external_storage_start_drag,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn external_storage_stub_returns_empty_and_unsupported() {
        assert!(external_storage_start_monitor().is_ok());
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(external_storage_stop_monitor()).is_ok());
        assert_eq!(rt.block_on(external_storage_list_devices()).unwrap()["devices"], json!([]));
        assert!(rt.block_on(external_storage_list_entries()).unwrap().is_empty());
        assert!(rt.block_on(external_storage_file_icons()).is_empty());
        assert_eq!(rt.block_on(external_storage_clipboard_state())["count"], json!(0));
        assert!(rt.block_on(external_storage_eject_device()).is_err());
        assert!(rt.block_on(external_storage_start_drag()).is_err());
    }
}
