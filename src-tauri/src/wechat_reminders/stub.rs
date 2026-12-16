//! Safe non-Windows fallback for WeChat UIA reminders (Tier C).

use serde_json::{json, Value};
use tauri::AppHandle;

const UNSUPPORTED: &str = "WeChat reminders are only supported on Windows.";

pub fn init(_app: &AppHandle) -> Result<(), String> {
    Ok(())
}

pub(crate) fn shutdown() {}

fn disabled_snapshot() -> Value {
    json!({
        "revision": 0,
        "enabled": false,
        "status": "disabled",
        "pending": false,
        "lastAttentionAt": null,
        "error": null,
        "previewEnabled": false,
        "previewStatus": "off",
        "hideMinimizedTaskbar": false,
        "messages": [],
    })
}

pub(crate) fn diagnostic_state() -> Result<Value, String> {
    Ok(json!({
        "enabled": false,
        "status": "disabled",
        "pending": false,
        "lastAttentionAt": null,
        "error": null,
        "previewEnabled": false,
        "previewStatus": "off",
        "messageCount": 0,
    }))
}

#[tauri::command]
pub fn get_wechat_reminder_state() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn clear_wechat_reminders() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn dismiss_wechat_conversation() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn set_wechat_reminders_enabled() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn set_wechat_message_preview_enabled() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn set_wechat_minimized_taskbar_hidden() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub async fn open_wechat() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn open_wechat_conversation() -> Result<bool, String> {
    Ok(false)
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::wechat_reminders::get_wechat_reminder_state,
            crate::wechat_reminders::clear_wechat_reminders,
            crate::wechat_reminders::dismiss_wechat_conversation,
            crate::wechat_reminders::set_wechat_reminders_enabled,
            crate::wechat_reminders::set_wechat_message_preview_enabled,
            crate::wechat_reminders::set_wechat_minimized_taskbar_hidden,
            crate::wechat_reminders::open_wechat,
            crate::wechat_reminders::open_wechat_conversation,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wechat_reminders_stub_returns_disabled_snapshot() {
        assert_eq!(diagnostic_state().unwrap()["messageCount"], json!(0));
        assert_eq!(get_wechat_reminder_state().unwrap()["enabled"], json!(false));
        assert_eq!(clear_wechat_reminders().unwrap()["pending"], json!(false));
        assert_eq!(dismiss_wechat_conversation().unwrap()["messages"], json!([]));
        assert_eq!(set_wechat_reminders_enabled().unwrap()["status"], json!("disabled"));
        assert_eq!(set_wechat_message_preview_enabled().unwrap()["previewStatus"], json!("off"));
        assert_eq!(set_wechat_minimized_taskbar_hidden().unwrap()["hideMinimizedTaskbar"], json!(false));
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(open_wechat()).is_err());
        assert!(!rt.block_on(open_wechat_conversation()).unwrap());
    }
}
