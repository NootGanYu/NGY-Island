//! Safe non-Windows fallback for Eye Care break overlay windows (Tier B).

use tauri::AppHandle;

#[expect(dead_code, reason = "Windows eye_care module contract kept for cross-platform parity")]
pub(crate) const EVENT: &str = "eye-care-break-changed";
#[expect(dead_code, reason = "Windows eye_care module contract kept for cross-platform parity")]
pub(crate) const WINDOW_PREFIX: &str = "eye-care-rest-";

#[derive(Clone, Debug, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BreakState;

pub(crate) fn init(_app: &AppHandle) {}

pub(crate) fn begin_session(_app: &AppHandle) -> Option<u64> {
    None
}

pub(crate) fn end_session(_app: &AppHandle) {}

pub(crate) fn publish(_app: &AppHandle, _session: u64, _snapshot: Option<BreakState>) {}

pub(crate) fn shutdown(_app: &AppHandle) {}

pub(crate) fn failure_notice(_app: &AppHandle) -> Option<(&'static str, &'static str)> {
    None
}

pub(crate) fn supports_host_windows(_manifest: &crate::plugin_host::PluginManifest) -> bool {
    false
}

pub(crate) fn from_publish(
    _data: &crate::plugin_host::PluginContributions,
    _status: &str,
    _english: bool,
) -> Option<BreakState> {
    None
}

#[tauri::command]
pub async fn get_eye_care_break() -> Option<BreakState> {
    None
}

#[tauri::command]
pub async fn show_eye_care_break_window() -> Result<(), String> {
    Err("Eye Care break windows are not supported on this platform yet.".into())
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::eye_care::get_eye_care_break,
            crate::eye_care::show_eye_care_break_window,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eye_care_stub_returns_none_and_unsupported() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(get_eye_care_break()).is_none());
        assert!(rt.block_on(show_eye_care_break_window()).is_err());
    }
}
