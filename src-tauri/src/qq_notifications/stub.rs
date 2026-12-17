//! Safe non-Windows fallback for QQ notification listener (Tier C).

use serde_json::{json, Value};
use tauri::AppHandle;

const UNSUPPORTED: &str = "QQ notifications are only supported on Windows.";

pub fn init(_app: &AppHandle) -> Result<(), String> {
    Ok(())
}

fn disabled_snapshot() -> Value {
    json!({
        "revision": 0,
        "enabled": false,
        "status": "disabled",
        "items": [],
        "error": null,
    })
}

pub(crate) fn diagnostic_state() -> Result<Value, String> {
    Ok(json!({
        "enabled": false,
        "status": "disabled",
        "error": null,
        "itemCount": 0,
    }))
}

#[tauri::command]
pub fn get_qq_notification_state() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn set_qq_notifications_enabled() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub async fn request_qq_notification_access() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub fn open_qq_notification_settings() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub fn clear_qq_notifications() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn dismiss_qq_contact() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub async fn open_qq() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::qq_notifications::get_qq_notification_state,
            crate::qq_notifications::set_qq_notifications_enabled,
            crate::qq_notifications::request_qq_notification_access,
            crate::qq_notifications::open_qq_notification_settings,
            crate::qq_notifications::clear_qq_notifications,
            crate::qq_notifications::dismiss_qq_contact,
            crate::qq_notifications::open_qq,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn qq_notifications_stub_returns_disabled_and_unsupported() {
        assert_eq!(diagnostic_state().unwrap()["itemCount"], json!(0));
        assert_eq!(get_qq_notification_state().unwrap()["enabled"], json!(false));
        assert_eq!(set_qq_notifications_enabled().unwrap()["status"], json!("disabled"));
        assert_eq!(clear_qq_notifications().unwrap()["items"], json!([]));
        assert_eq!(dismiss_qq_contact().unwrap()["revision"], json!(0));
        assert!(open_qq_notification_settings().is_err());
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(request_qq_notification_access()).is_err());
        assert!(rt.block_on(open_qq()).is_err());
    }
}
