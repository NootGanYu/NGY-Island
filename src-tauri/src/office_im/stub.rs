//! Safe non-Windows fallback for DingTalk/Feishu/WeCom taskbar flash reminders (Tier C).

use serde_json::{json, Value};
use tauri::AppHandle;

const UNSUPPORTED: &str = "Office IM flash reminders are only supported on Windows.";

pub fn init(_app: &AppHandle) -> Result<(), String> {
    Ok(())
}

fn disabled_snapshot() -> Value {
    let idle = json!({
        "enabled": false,
        "status": "disabled",
        "pending": false,
        "lastAttentionAt": null,
        "error": null,
    });
    json!({
        "revision": 0,
        "dingtalk": idle,
        "feishu": idle,
        "wecom": idle,
    })
}

#[tauri::command]
pub fn get_office_im_state() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn set_office_im_enabled() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub fn clear_office_im() -> Result<Value, String> {
    Ok(disabled_snapshot())
}

#[tauri::command]
pub async fn open_office_im() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::office_im::get_office_im_state,
            crate::office_im::set_office_im_enabled,
            crate::office_im::clear_office_im,
            crate::office_im::open_office_im,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn office_im_stub_returns_disabled_snapshot() {
        let state = get_office_im_state().unwrap();
        assert_eq!(state["dingtalk"]["enabled"], json!(false));
        assert_eq!(set_office_im_enabled().unwrap()["feishu"]["status"], json!("disabled"));
        assert_eq!(clear_office_im().unwrap()["wecom"]["pending"], json!(false));
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(open_office_im()).is_err());
    }
}
