//! Safe non-Windows fallback for foreground full-screen / game-mode watcher.

use serde::Serialize;
use tauri::AppHandle;

#[expect(dead_code, reason = "Windows fullscreen watcher event contract")]
pub(crate) const FOREGROUND_FULLSCREEN_CHANGED_EVENT: &str = "foreground-fullscreen-changed";

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForegroundFullscreen {
    active: bool,
    on_island_monitor: bool,
    browser_on_island_monitor: bool,
}

impl ForegroundFullscreen {
    #[expect(dead_code, reason = "Windows fullscreen watcher helper contract")]
    pub(crate) fn covers_island(&self) -> bool {
        self.active && self.on_island_monitor
    }
}

pub(crate) fn start(_app: &AppHandle) {}

pub(crate) fn end_for_summon(_app: &AppHandle) {}

#[tauri::command]
pub fn get_foreground_fullscreen() -> ForegroundFullscreen {
    ForegroundFullscreen::default()
}
