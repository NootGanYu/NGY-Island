//! Safe non-Windows fallback for Telegram notifications (Tier C).

use serde_json::{json, Value};
use tauri::AppHandle;

const UNSUPPORTED: &str = "Telegram notifications are only supported on Windows.";

pub fn init(_app: &AppHandle) -> Result<(), String> {
    Ok(())
}

fn disabled_snapshot() -> Value {
    json!({
        "revision": 0,
        "enabled": false,
        "status": "disabled",
        "error": null,
        "items": [],
    })
}

#[tauri::command]
pub fn get_telegram_notification_state() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn set_telegram_notifications_enabled() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub async fn open_telegram_notification() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn open_telegram() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn request_telegram_notification_access() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub fn open_telegram_notification_settings() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::telegram_notifications::get_telegram_notification_state,
            crate::telegram_notifications::set_telegram_notifications_enabled,
            crate::telegram_notifications::open_telegram_notification,
            crate::telegram_notifications::open_telegram,
            crate::telegram_notifications::request_telegram_notification_access,
            crate::telegram_notifications::open_telegram_notification_settings,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn telegram_notifications_stub_returns_disabled_and_unsupported() {
        assert_eq!(get_telegram_notification_state().unwrap()["enabled"], json!(false));
        assert_eq!(set_telegram_notifications_enabled().unwrap()["items"], json!([]));
        assert!(open_telegram_notification_settings().is_err());
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(open_telegram_notification()).is_err());
        assert!(rt.block_on(open_telegram()).is_err());
        assert!(rt.block_on(request_telegram_notification_access()).is_err());
    }
}
