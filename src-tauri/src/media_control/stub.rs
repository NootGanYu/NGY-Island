//! Safe non-Windows fallback for media control commands (Tier B).

use serde_json::{json, Value};

const UNSUPPORTED: &str = "Media control is not supported on this platform yet.";

#[tauri::command]
pub async fn get_media_diagnostics() -> Result<Value, String> {
    Ok(json!({ "players": [] }))
}

#[tauri::command]
pub async fn get_media_state() -> Result<Value, String> {
    Ok(json!({ "sessions": [] }))
}

#[tauri::command]
pub async fn get_audio_level() -> Result<Value, String> {
    Ok(json!({ "level": 0.0, "muted": false, "available": false }))
}

#[tauri::command]
pub async fn media_play_pause() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn media_next() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn media_previous() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn media_set_play_mode() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn media_seek() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn media_set_volume() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

pub(crate) mod hotkeys {
    use serde_json::{json, Value};

    #[tauri::command]
    pub fn set_media_shortcuts() -> Result<(), String> {
        Ok(())
    }

    #[tauri::command]
    pub fn get_media_shortcut_errors() -> Value {
        json!({})
    }
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::media_control::get_media_state,
            crate::media_control::get_media_diagnostics,
            crate::media_control::hotkeys::set_media_shortcuts,
            crate::media_control::hotkeys::get_media_shortcut_errors,
            crate::media_control::get_audio_level,
            crate::media_control::media_play_pause,
            crate::media_control::media_next,
            crate::media_control::media_previous,
            crate::media_control::media_set_play_mode,
            crate::media_control::media_seek,
            crate::media_control::media_set_volume,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unsupported_media_commands_degrade_safely() {
        let state = tauri::async_runtime::block_on(get_media_state()).unwrap();
        assert_eq!(state["sessions"], json!([]));
        assert!(tauri::async_runtime::block_on(media_play_pause()).is_err());
        assert_eq!(hotkeys::get_media_shortcut_errors(), json!({}));
    }
}
