//! macOS AppKit / CoreGraphics adapter for the floating island panel.
//!
//! Encapsulates all `unsafe` Cocoa/Quartz calls behind safe helpers with zero
//! Screen Recording or Accessibility TCC prompts.

use std::sync::{
    atomic::{AtomicBool, AtomicI32, Ordering},
    mpsc, Mutex, PoisonError,
};
use std::time::Duration;

use objc2::{msg_send, MainThreadMarker};
use objc2_app_kit::{
    NSApplication, NSApplicationActivationOptions, NSApplicationActivationPolicy, NSColor,
    NSRunningApplication, NSScreen, NSWindow, NSWindowCollectionBehavior, NSWindowStyleMask,
    NSWorkspace,
};
use objc2_core_graphics::{
    CGEvent, CGEventFlags, CGEventSource, CGEventSourceStateID, CGMouseButton,
};
use tauri::{Monitor, WebviewWindow};

/// `NSStatusWindowLevel` is 25; placing the island at 26 lets it sit seamlessly
/// above the macOS menu bar and beside/over the camera housing (notch).
const ISLAND_WINDOW_LEVEL: isize = 26;

/// PID of the previously frontmost application before the island took focus.
static PREVIOUS_APP_PID: AtomicI32 = AtomicI32::new(0);
/// Cached visibility of the main island window so background loops never round-trip to main.
static ISLAND_VISIBLE: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct ScreenNotchInfo {
    /// AppKit top-left logical coordinates (matching Quartz `CGEvent` / `CGWindowBounds`).
    pub(crate) logical_x: f64,
    pub(crate) logical_y: f64,
    pub(crate) logical_w: f64,
    pub(crate) logical_h: f64,
    /// Physical pixel geometry (matching Tauri `Monitor::position` / `size`).
    pub(crate) pos_x: i32,
    pub(crate) pos_y: i32,
    pub(crate) width: u32,
    pub(crate) height: u32,
    pub(crate) scale: f64,
    pub(crate) safe_area_top_px: i32,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct CachedIslandFrame {
    /// Window bounds in Quartz top-left logical screen points.
    pub(crate) logical_x: f64,
    pub(crate) logical_y: f64,
    pub(crate) logical_w: f64,
    pub(crate) logical_h: f64,
    /// Logical rectangle of the monitor hosting the island (Quartz top-left points).
    pub(crate) monitor_logical: (f64, f64, f64, f64),
}

static SCREEN_NOTCH_CACHE: Mutex<Vec<ScreenNotchInfo>> = Mutex::new(Vec::new());
static ISLAND_FRAME_CACHE: Mutex<Option<CachedIslandFrame>> = Mutex::new(None);

/// Configures the main island window on macOS as a floating, non-activating
/// panel surface that stays above the menu bar, spans all Spaces and
/// full-screen Spaces, never hides on deactivate, and stays out of Cmd+Tab.
pub(crate) fn configure_island_window(window: &WebviewWindow) {
    let apply = |win: &WebviewWindow, mtm: MainThreadMarker| {
        let app = NSApplication::sharedApplication(mtm);
        let _ = app.setActivationPolicy(NSApplicationActivationPolicy::Accessory);

        if let Ok(raw) = win.ns_window() {
            // SAFETY: `WebviewWindow::ns_window()` returns a valid `NSWindow *`
            // owned by Tauri for the lifetime of the window, and we are on the
            // AppKit main thread (`mtm`).
            let ns_window = unsafe { &*(raw as *const NSWindow) };
            let mask = ns_window.styleMask() | NSWindowStyleMask::NonactivatingPanel;
            ns_window.setStyleMask(mask);
            ns_window.setHidesOnDeactivate(false);
            ns_window.setAcceptsMouseMovedEvents(true);
            ns_window.setLevel(ISLAND_WINDOW_LEVEL);
            ns_window.setCollectionBehavior(
                NSWindowCollectionBehavior::CanJoinAllSpaces
                    | NSWindowCollectionBehavior::FullScreenAuxiliary
                    | NSWindowCollectionBehavior::Stationary
                    | NSWindowCollectionBehavior::IgnoresCycle,
            );
            ns_window.setCanHide(false);
            ns_window.setHasShadow(false);
            ns_window.setOpaque(false);
            ns_window.setBackgroundColor(Some(&NSColor::clearColor()));
            ns_window.setMovableByWindowBackground(false);
        }
        refresh_screen_notch_cache_on_main(mtm);
        sync_island_frame_cache_on_main(win, mtm);
    };

    if let Some(mtm) = MainThreadMarker::new() {
        apply(window, mtm);
    } else {
        let clone = window.clone();
        let _ = window.run_on_main_thread(move || {
            if let Some(mtm) = MainThreadMarker::new() {
                apply(&clone, mtm);
            }
        });
    }
}

/// Refreshes the cached per-screen physical notch / safe-area insets on the
/// AppKit main thread. Blocks briefly only when the cache is still empty (first
/// layout) so the first frame never observes a stale empty cache.
pub(crate) fn refresh_screen_notch_cache(window: &WebviewWindow) {
    if let Some(mtm) = MainThreadMarker::new() {
        refresh_screen_notch_cache_on_main(mtm);
        return;
    }
    let cache_empty = SCREEN_NOTCH_CACHE
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .is_empty();
    if cache_empty {
        let (tx, rx) = mpsc::channel();
        if window
            .run_on_main_thread(move || {
                if let Some(mtm) = MainThreadMarker::new() {
                    refresh_screen_notch_cache_on_main(mtm);
                }
                let _ = tx.send(());
            })
            .is_ok()
        {
            let _ = rx.recv_timeout(Duration::from_millis(200));
        }
    } else {
        let _ = window.run_on_main_thread(|| {
            if let Some(mtm) = MainThreadMarker::new() {
                refresh_screen_notch_cache_on_main(mtm);
            }
        });
    }
}

fn refresh_screen_notch_cache_on_main(mtm: MainThreadMarker) {
    let screens = NSScreen::screens(mtm);
    let primary_height = screens
        .firstObject()
        .map(|screen| screen.frame().size.height)
        .unwrap_or(0.0);

    let mut entries = Vec::with_capacity(screens.count());
    for screen in screens {
        let frame = screen.frame();
        let scale = screen.backingScaleFactor().max(1.0);
        // `NSScreen.safeAreaInsets` is available on macOS 12+; `top > 0` indicates
        // a physical display notch (camera housing).
        let insets = screen.safeAreaInsets();
        let safe_area_top_px = (insets.top.max(0.0) * scale).round() as i32;
        let top_left_y = primary_height - (frame.origin.y + frame.size.height);
        entries.push(ScreenNotchInfo {
            logical_x: frame.origin.x,
            logical_y: top_left_y,
            logical_w: frame.size.width,
            logical_h: frame.size.height,
            pos_x: (frame.origin.x * scale).round() as i32,
            pos_y: (top_left_y * scale).round() as i32,
            width: (frame.size.width * scale).round().max(0.0) as u32,
            height: (frame.size.height * scale).round().max(0.0) as u32,
            scale,
            safe_area_top_px,
        });
    }

    let mut cache = SCREEN_NOTCH_CACHE
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    *cache = entries;
}

fn sync_island_frame_cache_on_main(window: &WebviewWindow, mtm: MainThreadMarker) {
    let Ok(raw) = window.ns_window() else {
        return;
    };
    // SAFETY: `raw` is a valid `NSWindow *` on the AppKit main thread (`mtm`).
    let ns_window = unsafe { &*(raw as *const NSWindow) };
    let visible = ns_window.isVisible();
    ISLAND_VISIBLE.store(visible, Ordering::Release);

    let screens = NSScreen::screens(mtm);
    let primary_height = screens
        .firstObject()
        .map(|screen| screen.frame().size.height)
        .unwrap_or(0.0);
    let win_frame = ns_window.frame();
    let logical_y = primary_height - (win_frame.origin.y + win_frame.size.height);
    let monitor_logical = ns_window
        .screen()
        .or_else(|| screens.firstObject())
        .map(|screen| {
            let f = screen.frame();
            (f.origin.x, primary_height - (f.origin.y + f.size.height), f.size.width, f.size.height)
        })
        .unwrap_or((0.0, 0.0, 0.0, 0.0));

    let mut guard = ISLAND_FRAME_CACHE
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    *guard = Some(CachedIslandFrame {
        logical_x: win_frame.origin.x,
        logical_y,
        logical_w: win_frame.size.width,
        logical_h: win_frame.size.height,
        monitor_logical,
    });
}

/// Updates the cached logical frame and visibility of the main island window
/// whenever its geometry, visibility, or position changes.
pub(crate) fn sync_island_frame_cache(window: &WebviewWindow) {
    if let Some(mtm) = MainThreadMarker::new() {
        sync_island_frame_cache_on_main(window, mtm);
    } else {
        let clone = window.clone();
        let _ = window.run_on_main_thread(move || {
            if let Some(mtm) = MainThreadMarker::new() {
                sync_island_frame_cache_on_main(&clone, mtm);
            }
        });
    }
}

/// Marks the cached island visibility immediately (used on hide/show transitions).
pub(crate) fn set_island_cached_visible(visible: bool) {
    ISLAND_VISIBLE.store(visible, Ordering::Release);
}

/// Returns the cached visibility without blocking the AppKit main thread.
pub(crate) fn is_island_cached_visible() -> bool {
    ISLAND_VISIBLE.load(Ordering::Acquire)
}

/// Returns the cached logical window rectangle without touching the main thread.
pub(crate) fn cached_island_frame() -> Option<CachedIslandFrame> {
    *ISLAND_FRAME_CACHE
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
}

/// Returns the cached logical monitor rectangle hosting the island (Quartz points).
pub(crate) fn island_monitor_logical_rect() -> Option<(f64, f64, f64, f64)> {
    cached_island_frame()
        .map(|frame| frame.monitor_logical)
        .filter(|(_, _, w, h)| *w > 0.0 && *h > 0.0)
}

/// Reads the current global pointer position in Quartz top-left logical points
/// with zero main-thread round-trips and zero TCC prompts.
pub(crate) fn cursor_position_logical() -> Option<(f64, f64)> {
    let event = CGEvent::new(None)?;
    let point = CGEvent::location(Some(&event));
    Some((point.x, point.y))
}

fn apply_ignores_mouse_events(window: &WebviewWindow, ignore: bool) -> bool {
    let Ok(raw) = window.ns_window() else {
        return false;
    };
    // SAFETY: `raw` is a valid `NSWindow *` on the AppKit main thread.
    let ns_window = unsafe { &*(raw as *const NSWindow) };
    ns_window.setIgnoresMouseEvents(ignore);
    true
}

/// Applies `NSWindow.ignoresMouseEvents` on the AppKit main thread and reports whether
/// it was applied before the short wait timed out. Callers retry on `false` so a click
/// cannot land while the window still has a stale pass-through state.
pub(crate) fn set_ignores_mouse_events(window: &WebviewWindow, ignore: bool) -> bool {
    if MainThreadMarker::new().is_some() {
        return apply_ignores_mouse_events(window, ignore);
    }
    let clone = window.clone();
    let (tx, rx) = mpsc::channel();
    if window
        .run_on_main_thread(move || {
            let _ = tx.send(apply_ignores_mouse_events(&clone, ignore));
        })
        .is_err()
    {
        return false;
    }
    rx.recv_timeout(Duration::from_millis(100)).unwrap_or(false)
}

/// Returns whether the given Tauri monitor has a physical display notch.
/// Matches by physical pixel geometry or logical size+scale so mixed-DPI
/// multi-monitor topologies remain accurate.
pub(crate) fn monitor_has_notch(monitor: &Monitor) -> bool {
    let pos = monitor.position();
    let size = monitor.size();
    let scale = monitor.scale_factor().max(1.0);
    let logical_w = f64::from(size.width) / scale;
    let logical_h = f64::from(size.height) / scale;
    let cache = SCREEN_NOTCH_CACHE
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    cache.iter().any(|entry| {
        if entry.safe_area_top_px <= 0 {
            return false;
        }
        let exact_physical = (entry.pos_x - pos.x).abs() <= 4
            && (entry.pos_y - pos.y).abs() <= 4
            && entry.width.abs_diff(size.width) <= 4
            && entry.height.abs_diff(size.height) <= 4;
        if exact_physical {
            return true;
        }
        // Mixed-DPI fallback: `Monitor::position()` uses primary-screen scale on some
        // macOS versions while `NSScreen::frame()` is always in global logical points.
        let same_size = (entry.logical_w - logical_w).abs() <= 2.0
            && (entry.logical_h - logical_h).abs() <= 2.0
            && (entry.scale - scale).abs() <= 0.05;
        let same_logical_origin = (entry.logical_x - f64::from(pos.x) / scale).abs() <= 4.0
            && (entry.logical_y - f64::from(pos.y) / scale).abs() <= 4.0;
        same_size && (same_logical_origin || cache.iter().filter(|s| s.safe_area_top_px > 0).count() == 1)
    })
}

/// Shows or raises the island window above status-level overlays without
/// activating the application or stealing keyboard focus.
pub(crate) fn order_front_without_activating(window: &WebviewWindow) {
    ISLAND_VISIBLE.store(true, Ordering::Release);
    let clone = window.clone();
    let _ = window.run_on_main_thread(move || {
        if let Ok(raw) = clone.ns_window() {
            // SAFETY: `raw` is a valid `NSWindow *` on the AppKit main thread.
            let ns_window = unsafe { &*(raw as *const NSWindow) };
            ns_window.orderFrontRegardless();
            if let Some(mtm) = MainThreadMarker::new() {
                sync_island_frame_cache_on_main(&clone, mtm);
            }
        }
    });
}

/// Returns whether the primary (left) mouse button is currently pressed.
/// Uses Quartz `CGEventSourceButtonState`, which requires zero TCC permissions.
pub(crate) fn is_left_button_down() -> bool {
    CGEventSource::button_state(
        CGEventSourceStateID::CombinedSessionState,
        CGMouseButton::Left,
    )
}

/// Returns whether any standard mouse button (left, right, or middle) is pressed.
pub(crate) fn is_any_button_down() -> bool {
    CGEventSource::button_state(
        CGEventSourceStateID::CombinedSessionState,
        CGMouseButton::Left,
    ) || CGEventSource::button_state(
        CGEventSourceStateID::CombinedSessionState,
        CGMouseButton::Right,
    ) || CGEventSource::button_state(
        CGEventSourceStateID::CombinedSessionState,
        CGMouseButton::Center,
    )
}

/// Returns whether Command, Option, or Control is currently held down.
pub(crate) fn is_shortcut_modifier_down() -> bool {
    let flags = CGEventSource::flags_state(CGEventSourceStateID::CombinedSessionState);
    flags.intersects(
        CGEventFlags::MaskCommand | CGEventFlags::MaskAlternate | CGEventFlags::MaskControl,
    )
}

fn frontmost_app_pid_on_main() -> Option<i32> {
    let workspace = NSWorkspace::sharedWorkspace();
    let app = workspace.frontmostApplication()?;
    Some(app.processIdentifier())
}

/// Records the currently frontmost external application's PID on the main thread
/// (e.g. before opening the standalone clipboard window or focusing an input).
pub(crate) fn remember_frontmost_app(window: &WebviewWindow) {
    let record = || {
        let self_pid = std::process::id() as i32;
        if let Some(pid) = frontmost_app_pid_on_main() {
            if pid != self_pid {
                PREVIOUS_APP_PID.store(pid, Ordering::SeqCst);
            }
        }
    };
    if MainThreadMarker::new().is_some() {
        record();
    } else {
        let _ = window.run_on_main_thread(record);
    }
}

fn activate_island_for_input_on_main(window: &WebviewWindow, mtm: MainThreadMarker) {
    let self_pid = std::process::id() as i32;
    if let Some(pid) = frontmost_app_pid_on_main() {
        if pid != self_pid {
            PREVIOUS_APP_PID.store(pid, Ordering::SeqCst);
        }
    }
    if let Ok(raw) = window.ns_window() {
        // SAFETY: `raw` is a valid `NSWindow *` on the AppKit main thread (`mtm`).
        let ns_window = unsafe { &*(raw as *const NSWindow) };
        let mask = ns_window.styleMask() & !NSWindowStyleMask::NonactivatingPanel;
        ns_window.setStyleMask(mask);
        let app = NSApplication::sharedApplication(mtm);
        #[expect(deprecated, reason = "Non-activating accessory panels need activateIgnoringOtherApps to take key focus for text fields.")]
        app.activateIgnoringOtherApps(true);
        ns_window.makeKeyAndOrderFront(None);
    }
}

fn release_island_focus_on_main(window: &WebviewWindow) {
    if let Ok(raw) = window.ns_window() {
        // SAFETY: `raw` is a valid `NSWindow *` on the AppKit main thread.
        let ns_window = unsafe { &*(raw as *const NSWindow) };
        let mask = ns_window.styleMask() | NSWindowStyleMask::NonactivatingPanel;
        ns_window.setStyleMask(mask);
        ns_window.resignKeyWindow();
    }
    let previous_pid = PREVIOUS_APP_PID.swap(0, Ordering::SeqCst);
    if previous_pid <= 0 {
        return;
    }
    let self_pid = std::process::id() as i32;
    if frontmost_app_pid_on_main() != Some(self_pid) {
        return;
    }
    if let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(previous_pid) {
        #[expect(deprecated, reason = "NSRunningApplication::activateWithOptions is required to hand key focus back to the previous app.")]
        let options = NSApplicationActivationOptions::ActivateIgnoringOtherApps;
        // SAFETY: `activateWithOptions:` is a standard Objective-C selector on
        // `NSRunningApplication` taking `NSApplicationActivationOptions`.
        let _: bool = unsafe { msg_send![&*app, activateWithOptions: options] };
    }
}

/// Temporarily switches the island panel out of non-activating mode so keyboard
/// text input reaches it, remembering the prior frontmost application.
pub(crate) fn take_hover_focus(window: &WebviewWindow) -> Result<bool, String> {
    if is_left_button_down() || is_shortcut_modifier_down() {
        return Ok(false);
    }
    let clone = window.clone();
    if let Some(mtm) = MainThreadMarker::new() {
        activate_island_for_input_on_main(&clone, mtm);
        return Ok(true);
    }
    let (tx, rx) = mpsc::channel();
    window
        .run_on_main_thread(move || {
            if let Some(mtm) = MainThreadMarker::new() {
                activate_island_for_input_on_main(&clone, mtm);
            }
            let _ = tx.send(());
        })
        .map_err(|error| error.to_string())?;
    let _ = rx.recv_timeout(Duration::from_millis(200));
    Ok(true)
}

/// Focuses the island in response to a global shortcut, remembering the prior
/// frontmost application so collapsing hands focus back.
pub(crate) fn focus_for_shortcut(window: &WebviewWindow) {
    let clone = window.clone();
    if let Some(mtm) = MainThreadMarker::new() {
        activate_island_for_input_on_main(&clone, mtm);
    } else {
        let _ = window.run_on_main_thread(move || {
            if let Some(mtm) = MainThreadMarker::new() {
                activate_island_for_input_on_main(&clone, mtm);
            }
        });
    }
}

/// Restores non-activating panel mode and hands keyboard focus back to the
/// previously frontmost application if the island still holds focus.
pub(crate) fn release_hover_focus(window: &WebviewWindow) -> Result<bool, String> {
    if is_left_button_down() || is_shortcut_modifier_down() {
        return Ok(false);
    }
    let clone = window.clone();
    if MainThreadMarker::new().is_some() {
        release_island_focus_on_main(&clone);
        return Ok(true);
    }
    let (tx, rx) = mpsc::channel();
    window
        .run_on_main_thread(move || {
            release_island_focus_on_main(&clone);
            let _ = tx.send(());
        })
        .map_err(|error| error.to_string())?;
    let _ = rx.recv_timeout(Duration::from_millis(200));
    Ok(true)
}

/// Activates the previously frontmost application on the AppKit main thread so
/// an opt-in auto-paste can deliver Cmd+V back to it. Returns whether an
/// external app was actually activated.
pub(crate) fn activate_previous_app(window: &WebviewWindow) -> bool {
    let previous_pid = PREVIOUS_APP_PID.load(Ordering::SeqCst);
    let self_pid = std::process::id() as i32;
    if previous_pid <= 0 || previous_pid == self_pid {
        return false;
    }
    let activate = move || {
        let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(previous_pid)
        else {
            return false;
        };
        #[expect(deprecated, reason = "NSRunningApplication::activateWithOptions is required to reactivate the paste target app.")]
        let options = NSApplicationActivationOptions::ActivateIgnoringOtherApps;
        // SAFETY: `activateWithOptions:` is a standard Objective-C selector on
        // `NSRunningApplication` taking `NSApplicationActivationOptions`.
        let ok: bool = unsafe { msg_send![&*app, activateWithOptions: options] };
        ok
    };
    if MainThreadMarker::new().is_some() {
        return activate();
    }
    let (tx, rx) = mpsc::channel();
    if window
        .run_on_main_thread(move || {
            let _ = tx.send(activate());
        })
        .is_err()
    {
        return false;
    }
    rx.recv_timeout(Duration::from_millis(300)).unwrap_or(false)
}
