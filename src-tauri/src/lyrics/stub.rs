//! Safe non-Windows fallback for synced lyrics commands (Tier B).

use serde_json::Value;

const UNSUPPORTED: &str = "Lyrics lookup is not supported on this platform yet.";

#[cfg_attr(not(test), expect(dead_code, reason = "Windows lyrics helper contract kept for cross-platform parity"))]
pub(crate) fn is_lx_music_player(_source_app_id: Option<&str>) -> bool {
    false
}

#[tauri::command]
pub async fn get_lyrics() -> Result<Option<Value>, String> {
    Ok(None)
}

#[tauri::command]
pub async fn set_apple_music_token() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn clear_apple_music_token() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn has_apple_music_token() -> bool {
    false
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::lyrics::get_lyrics,
            crate::lyrics::set_apple_music_token,
            crate::lyrics::clear_apple_music_token,
            crate::lyrics::has_apple_music_token,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lyrics_stub_returns_empty_and_unsupported() {
        assert!(!is_lx_music_player(Some("lx-music")));
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(get_lyrics()).unwrap().is_none());
        assert!(rt.block_on(set_apple_music_token()).is_err());
        assert!(rt.block_on(clear_apple_music_token()).is_ok());
        assert!(!rt.block_on(has_apple_music_token()));
    }
}
