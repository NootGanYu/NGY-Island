//! Safe non-Windows fallback for Windows Toast Notification Capture (Tier C).

use serde_json::{json, Value};
use tauri::AppHandle;

const UNSUPPORTED: &str = "Notification capture is only supported on Windows.";

pub fn init(_app: &AppHandle) {}

#[tauri::command]
pub fn get_notification_capture_config() -> Value {
    json!({ "enabled": false, "captureSound": "off", "apps": [] })
}

#[tauri::command]
pub fn set_notification_capture_config() -> Result<Value, String> {
    Ok(get_notification_capture_config())
}

#[tauri::command]
pub fn get_captured_notifications() -> Vec<Value> {
    Vec::new()
}

#[tauri::command]
pub async fn clear_filtered_notifications() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn remove_captured_notification() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub fn list_notification_app_entries() -> Vec<Value> {
    Vec::new()
}

#[tauri::command]
pub async fn import_capture_sound() -> Result<String, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn read_capture_sound() -> Result<String, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub fn get_notification_history() -> Vec<Value> {
    Vec::new()
}

#[tauri::command]
pub async fn clear_notification_history() -> Result<(), String> {
    Ok(())
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::notification_capture::get_notification_capture_config,
            crate::notification_capture::set_notification_capture_config,
            crate::notification_capture::get_captured_notifications,
            crate::notification_capture::clear_filtered_notifications,
            crate::notification_capture::remove_captured_notification,
            crate::notification_capture::list_notification_app_entries,
            crate::notification_capture::import_capture_sound,
            crate::notification_capture::read_capture_sound,
            crate::notification_capture::get_notification_history,
            crate::notification_capture::clear_notification_history,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notification_capture_stub_returns_disabled_defaults() {
        assert_eq!(get_notification_capture_config()["enabled"], json!(false));
        assert_eq!(set_notification_capture_config().unwrap()["enabled"], json!(false));
        assert!(get_captured_notifications().is_empty());
        assert!(list_notification_app_entries().is_empty());
        assert!(get_notification_history().is_empty());
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(clear_filtered_notifications()).is_ok());
        assert!(rt.block_on(remove_captured_notification()).is_ok());
        assert!(rt.block_on(clear_notification_history()).is_ok());
        assert!(rt.block_on(import_capture_sound()).is_err());
        assert!(rt.block_on(read_capture_sound()).is_err());
    }
}
