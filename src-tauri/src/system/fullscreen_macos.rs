//! macOS foreground full-screen and screen-lock detection with zero TCC prompts.
//!
//! All Core Foundation / CoreGraphics / AppKit FFI calls live in
//! `crate::platform::macos_fullscreen`; this module contains only safe state
//! management and event broadcasting.

use std::{
    sync::{Mutex, PoisonError},
    thread,
    time::Duration,
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::platform::{macos_fullscreen, macos_panel};

pub(crate) const FOREGROUND_FULLSCREEN_CHANGED_EVENT: &str = "foreground-fullscreen-changed";

const POLL_INTERVAL: Duration = Duration::from_millis(1200);

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForegroundFullscreen {
    active: bool,
    on_island_monitor: bool,
    browser_on_island_monitor: bool,
}

static STATE: Mutex<ForegroundFullscreen> = Mutex::new(ForegroundFullscreen {
    active: false,
    on_island_monitor: false,
    browser_on_island_monitor: false,
});

fn sample(app: &AppHandle) -> ForegroundFullscreen {
    if macos_fullscreen::is_screen_locked() {
        return ForegroundFullscreen {
            active: true,
            on_island_monitor: true,
            browser_on_island_monitor: false,
        };
    }
    let Some(window) = app.get_webview_window(crate::island::WINDOW_LABEL) else {
        return ForegroundFullscreen::default();
    };
    let Some(monitor_logical) = macos_panel::island_monitor_logical_rect() else {
        return ForegroundFullscreen::default();
    };
    let Some((pid, is_browser)) = macos_fullscreen::frontmost_app_info(&window) else {
        return ForegroundFullscreen::default();
    };
    if pid == std::process::id() as i32 {
        return ForegroundFullscreen::default();
    }
    let covers = macos_fullscreen::frontmost_covers_rect(pid, monitor_logical);
    ForegroundFullscreen {
        active: covers,
        on_island_monitor: covers,
        browser_on_island_monitor: covers && is_browser,
    }
}

pub(crate) fn start(app: &AppHandle) {
    let app = app.clone();
    let _ = thread::Builder::new()
        .name("macos-fullscreen-watch".into())
        .spawn(move || loop {
            if macos_panel::is_island_cached_visible() {
                let next = sample(&app);
                let changed = {
                    let mut guard = STATE.lock().unwrap_or_else(PoisonError::into_inner);
                    if *guard != next {
                        *guard = next;
                        true
                    } else {
                        false
                    }
                };
                if changed {
                    let _ = app.emit(FOREGROUND_FULLSCREEN_CHANGED_EVENT, next);
                }
            }
            thread::sleep(POLL_INTERVAL);
        });
}

pub(crate) fn end_for_summon(_app: &AppHandle) {}

#[tauri::command]
pub fn get_foreground_fullscreen() -> ForegroundFullscreen {
    *STATE.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests {
    use super::macos_fullscreen::bounds_cover_monitor;

    #[test]
    fn bounds_cover_monitor_handles_exact_and_tolerance() {
        let monitor = (0.0, 0.0, 1512.0, 982.0);
        assert!(bounds_cover_monitor((0.0, 0.0, 1512.0, 982.0), monitor));
        assert!(bounds_cover_monitor((2.0, 2.0, 1508.0, 978.0), monitor));
        assert!(!bounds_cover_monitor((0.0, 38.0, 1512.0, 944.0), monitor));
        assert!(!bounds_cover_monitor((100.0, 100.0, 800.0, 600.0), monitor));
    }
}
