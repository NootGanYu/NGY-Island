//! Safe non-Windows fallback for Screenshot, OCR, Pin & Screen Recording (Tier B/C).

use serde_json::Value;
use tauri::AppHandle;

const UNSUPPORTED: &str = "Screenshot and screen recording are not supported on this platform yet.";

pub(crate) fn init(_app: &AppHandle) {}

pub(crate) fn cleanup_pin(_app: &AppHandle, _label: &str) {}

pub(crate) mod ocr_resources {
    use super::UNSUPPORTED;

    #[tauri::command]
    pub fn screenshot_ocr_installed() -> bool {
        false
    }

    #[tauri::command]
    pub async fn install_screenshot_ocr() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
}

pub(crate) mod scroll_capture {
    use super::UNSUPPORTED;

    #[tauri::command]
    pub async fn screenshot_scroll_start() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_scroll_control() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
}

pub(crate) mod document_api {
    use super::UNSUPPORTED;
    use serde_json::Value;

    #[tauri::command]
    pub async fn screenshot_document_info() -> Result<Value, String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_document_image() -> Result<String, String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_document_export() -> Result<String, String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_document_save() -> Result<String, String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_document_copy() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_document_ocr() -> Result<Value, String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_document_pin() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
}

pub(crate) mod window {
    use super::UNSUPPORTED;
    use serde_json::Value;
    use tauri::AppHandle;

    pub(crate) const WINDOW_LABEL: &str = "screenshot";

    pub(crate) fn destroyed(_app: &AppHandle) {}

    #[tauri::command]
    pub async fn screenshot_frame() -> Result<Value, String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_activate() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_dismiss() -> Result<(), String> {
        Ok(())
    }

    #[tauri::command]
    pub async fn screenshot_failed() -> Result<(), String> {
        Ok(())
    }

    #[tauri::command]
    pub async fn screenshot_close() -> Result<(), String> {
        Ok(())
    }

    #[tauri::command]
    pub async fn screenshot_ready() -> Result<(), String> {
        Ok(())
    }
}

pub(crate) mod hotkey {
    #[tauri::command]
    pub fn set_screenshot_shortcut() -> Result<(), String> {
        Ok(())
    }
}

pub(crate) mod runtime {
    use super::UNSUPPORTED;
    use serde_json::{json, Value};

    #[tauri::command]
    pub fn configure_screenshot_plugin() -> Result<(), String> {
        Ok(())
    }

    #[tauri::command]
    pub fn configure_screenshot_recording() -> Result<(), String> {
        Ok(())
    }

    #[tauri::command]
    pub fn screenshot_capabilities() -> Value {
        json!({ "supported": false, "recording": false, "ocr": false })
    }

    #[tauri::command]
    pub async fn screenshot_start_task() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
}

pub(crate) mod recording {
    use super::UNSUPPORTED;
    use serde_json::{json, Value};

    pub(crate) mod cache {
        use std::path::{Path, PathBuf};
        use tauri::AppHandle;

        pub(crate) fn staged_root(_app: &AppHandle) -> Result<PathBuf, String> {
            Err("Screen recording staging is unsupported on this platform.".into())
        }

        pub(crate) fn remove_staged_if_unreferenced_dir(_staged_dir: &Path, _path: &Path) {}

        pub(crate) fn remove_staged_if_unreferenced(_app: &AppHandle, _path: &Path) {}

        pub(crate) fn cleanup_staged_orphans(_app: &AppHandle) {}
    }

    #[tauri::command]
    pub async fn screenshot_recording_devices() -> Result<Value, String> {
        Ok(json!({ "microphones": [], "systemAudio": false }))
    }

    #[tauri::command]
    pub async fn screenshot_recording_start() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }

    #[tauri::command]
    pub async fn screenshot_recording_control() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }

    pub(crate) mod panel {
        #[tauri::command]
        pub async fn screenshot_recording_clip() -> Result<(), String> {
            Ok(())
        }

        #[tauri::command]
        pub async fn screenshot_recording_panel_size() -> Result<(), String> {
            Ok(())
        }
    }

    pub(crate) mod export {
        use super::UNSUPPORTED;
        use serde_json::Value;

        #[tauri::command]
        pub async fn screenshot_recording_preview() -> Result<Value, String> {
            Err(UNSUPPORTED.into())
        }

        #[tauri::command]
        pub async fn screenshot_recording_export() -> Result<String, String> {
            Err(UNSUPPORTED.into())
        }

        #[tauri::command]
        pub async fn screenshot_recording_copy() -> Result<(), String> {
            Err(UNSUPPORTED.into())
        }
    }
}

#[tauri::command]
pub async fn screenshot_copy_png() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_save_png() -> Result<String, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_save_png_to() -> Result<String, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_pin_image() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_pin_close() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn screenshot_pin_destroy() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub fn screenshot_pinned_src() -> Result<String, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_copy_text() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_copy_document() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_pin_copy_image() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_pin_save_image() -> Result<String, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_pin_ocr_lines() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_pin_menu() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_pin_reveal() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_ocr() -> Result<String, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub async fn screenshot_ocr_lines() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub fn screenshot_fonts() -> Vec<String> {
    Vec::new()
}

#[tauri::command]
pub fn screenshot_trace() {}

#[tauri::command]
pub async fn screenshot_open() -> Result<(), String> {
    Err(UNSUPPORTED.into())
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::screenshot::ocr_resources::screenshot_ocr_installed,
            crate::screenshot::ocr_resources::install_screenshot_ocr,
            crate::screenshot::screenshot_copy_png,
            crate::screenshot::screenshot_save_png,
            crate::screenshot::screenshot_save_png_to,
            crate::screenshot::screenshot_pin_image,
            crate::screenshot::screenshot_pin_close,
            crate::screenshot::screenshot_pin_destroy,
            crate::screenshot::screenshot_pinned_src,
            crate::screenshot::screenshot_copy_text,
            crate::screenshot::screenshot_copy_document,
            crate::screenshot::screenshot_pin_copy_image,
            crate::screenshot::screenshot_pin_save_image,
            crate::screenshot::screenshot_pin_ocr_lines,
            crate::screenshot::screenshot_pin_menu,
            crate::screenshot::screenshot_pin_reveal,
            crate::screenshot::screenshot_ocr,
            crate::screenshot::screenshot_ocr_lines,
            crate::screenshot::screenshot_fonts,
            crate::screenshot::screenshot_trace,
            crate::screenshot::screenshot_open,
            crate::screenshot::scroll_capture::screenshot_scroll_start,
            crate::screenshot::scroll_capture::screenshot_scroll_control,
            crate::screenshot::document_api::screenshot_document_info,
            crate::screenshot::document_api::screenshot_document_image,
            crate::screenshot::document_api::screenshot_document_export,
            crate::screenshot::document_api::screenshot_document_save,
            crate::screenshot::document_api::screenshot_document_copy,
            crate::screenshot::document_api::screenshot_document_ocr,
            crate::screenshot::document_api::screenshot_document_pin,
            crate::screenshot::window::screenshot_frame,
            crate::screenshot::window::screenshot_activate,
            crate::screenshot::window::screenshot_dismiss,
            crate::screenshot::window::screenshot_failed,
            crate::screenshot::window::screenshot_close,
            crate::screenshot::hotkey::set_screenshot_shortcut,
            crate::screenshot::runtime::configure_screenshot_plugin,
            crate::screenshot::runtime::configure_screenshot_recording,
            crate::screenshot::recording::screenshot_recording_devices,
            crate::screenshot::recording::panel::screenshot_recording_clip,
            crate::screenshot::recording::panel::screenshot_recording_panel_size,
            crate::screenshot::recording::screenshot_recording_start,
            crate::screenshot::recording::screenshot_recording_control,
            crate::screenshot::recording::export::screenshot_recording_preview,
            crate::screenshot::recording::export::screenshot_recording_export,
            crate::screenshot::recording::export::screenshot_recording_copy,
            crate::screenshot::runtime::screenshot_capabilities,
            crate::screenshot::runtime::screenshot_start_task,
            crate::screenshot::window::screenshot_ready,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn screenshot_stub_returns_unsupported_without_blocking() {
        assert!(!ocr_resources::screenshot_ocr_installed());
        assert!(tauri::async_runtime::block_on(screenshot_open()).is_err());
        assert_eq!(runtime::screenshot_capabilities()["supported"], false);
    }
}
