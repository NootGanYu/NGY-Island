//! macOS CoreGraphics / CoreFoundation / AppKit adapter for full-screen and screen-lock detection.
//!
//! All `unsafe` Core Foundation and Quartz FFI calls for full-screen detection are isolated here
//! with runtime `CFGetTypeID` checks before any pointer cast.

use std::ffi::c_void;

use objc2::MainThreadMarker;
use objc2_app_kit::NSWorkspace;
use objc2_core_foundation::{
    CFArray, CFBoolean, CFDictionary, CFGetTypeID, CFNumber, CFRetained, CFString, CFType,
    ConcreteType,
};
use objc2_core_graphics::{
    kCGNullWindowID, CGWindowListCopyWindowInfo, CGWindowListOption,
};
use tauri::WebviewWindow;

const BROWSER_BUNDLE_PREFIXES: &[&str] = &[
    "com.apple.Safari",
    "com.google.Chrome",
    "company.thebrowser.Browser",
    "org.mozilla.firefox",
    "com.microsoft.edgemac",
    "com.brave.Browser",
    "com.kagi.kagimacOS",
    "app.zen-browser.zen",
    "com.operasoftware.Opera",
    "com.vivaldi.Vivaldi",
];

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGSessionCopyCurrentDictionary() -> *const CFDictionary;
}

/// Checks whether a raw CFTypeRef has the expected Core Foundation type ID.
fn is_cf_type<T: ConcreteType>(raw: *const c_void) -> bool {
    if raw.is_null() {
        return false;
    }
    // SAFETY: Caller passes a non-null Core Foundation object pointer obtained
    // from a CoreGraphics/CoreFoundation API; `CFGetTypeID` only inspects the
    // CF header tag without mutating or taking ownership.
    let cf_ref = unsafe { &*(raw.cast::<CFType>()) };
    CFGetTypeID(Some(cf_ref)) == T::type_id()
}

/// Returns whether the macOS session screen is currently locked.
pub(crate) fn is_screen_locked() -> bool {
    // SAFETY: `CGSessionCopyCurrentDictionary` returns an owned `CFDictionaryRef`
    // (or null) following the Core Foundation Create Rule.
    let raw = unsafe { CGSessionCopyCurrentDictionary() };
    let Some(ptr) = std::ptr::NonNull::new(raw.cast_mut()) else {
        return false;
    };
    // SAFETY: `ptr` is non-null and owned per Core Foundation Create Rule.
    let dict = unsafe { CFRetained::from_raw(ptr) };
    let key = CFString::from_static_str("CGSSessionScreenIsLocked");
    // SAFETY: `dict` is a valid `CFDictionary` and `key` is a valid `CFString`.
    let value = unsafe { dict.value((&*key as *const CFString).cast::<c_void>()) };
    if !is_cf_type::<CFBoolean>(value) {
        return false;
    }
    // SAFETY: Verified `CFGetTypeID(value) == CFBoolean::type_id()` above.
    let boolean = unsafe { &*(value.cast::<CFBoolean>()) };
    boolean.value()
}

/// Reads the frontmost application's PID and whether it is a known web browser
/// safely on the AppKit main thread.
pub(crate) fn frontmost_app_info(window: &WebviewWindow) -> Option<(i32, bool)> {
    let read = || {
        let workspace = NSWorkspace::sharedWorkspace();
        let app = workspace.frontmostApplication()?;
        let pid = app.processIdentifier();
        let is_browser = app
            .bundleIdentifier()
            .map(|bundle| {
                let id = bundle.to_string();
                BROWSER_BUNDLE_PREFIXES
                    .iter()
                    .any(|prefix| id.starts_with(prefix))
            })
            .unwrap_or(false);
        Some((pid, is_browser))
    };

    if MainThreadMarker::new().is_some() {
        return read();
    }
    let (tx, rx) = std::sync::mpsc::channel();
    if window
        .run_on_main_thread(move || {
            let _ = tx.send(read());
        })
        .is_err()
    {
        return None;
    }
    rx.recv_timeout(std::time::Duration::from_millis(200))
        .ok()
        .flatten()
}

fn cf_dict_i64(dict: &CFDictionary, key: &'static str) -> Option<i64> {
    let cf_key = CFString::from_static_str(key);
    // SAFETY: `dict` and `cf_key` are valid Core Foundation objects.
    let raw = unsafe { dict.value((&*cf_key as *const CFString).cast::<c_void>()) };
    if !is_cf_type::<CFNumber>(raw) {
        return None;
    }
    // SAFETY: Verified `CFGetTypeID(raw) == CFNumber::type_id()` above.
    let num = unsafe { &*(raw.cast::<CFNumber>()) };
    num.as_i64()
}

fn cf_dict_f64(dict: &CFDictionary, key: &'static str) -> Option<f64> {
    let cf_key = CFString::from_static_str(key);
    // SAFETY: `dict` and `cf_key` are valid Core Foundation objects.
    let raw = unsafe { dict.value((&*cf_key as *const CFString).cast::<c_void>()) };
    if !is_cf_type::<CFNumber>(raw) {
        return None;
    }
    // SAFETY: Verified `CFGetTypeID(raw) == CFNumber::type_id()` above.
    let num = unsafe { &*(raw.cast::<CFNumber>()) };
    num.as_f64()
}

/// Checks whether any on-screen layer-0 window owned by `frontmost_pid` covers
/// the given logical monitor rectangle `(x, y, width, height)` in Quartz screen points.
pub(crate) fn frontmost_covers_rect(frontmost_pid: i32, rect: (f64, f64, f64, f64)) -> bool {
    let options =
        CGWindowListOption::OptionOnScreenOnly | CGWindowListOption::ExcludeDesktopElements;
    let Some(list) = CGWindowListCopyWindowInfo(options, kCGNullWindowID) else {
        return false;
    };
    let array: &CFArray = &list;
    let count = array.count();

    for idx in 0..count {
        // SAFETY: `idx` is within `0..count` of the `CFArray`.
        let item = unsafe { array.value_at_index(idx) };
        if !is_cf_type::<CFDictionary>(item) {
            continue;
        }
        // SAFETY: Verified `CFGetTypeID(item) == CFDictionary::type_id()` above.
        let dict = unsafe { &*(item.cast::<CFDictionary>()) };
        let Some(owner_pid) = cf_dict_i64(dict, "kCGWindowOwnerPID") else {
            continue;
        };
        if owner_pid as i32 != frontmost_pid {
            continue;
        }
        let layer = cf_dict_i64(dict, "kCGWindowLayer").unwrap_or(-1);
        if layer != 0 {
            continue;
        }
        let bounds_key = CFString::from_static_str("kCGWindowBounds");
        // SAFETY: `dict` and `bounds_key` are valid CF objects.
        let bounds_ptr = unsafe { dict.value((&*bounds_key as *const CFString).cast::<c_void>()) };
        if !is_cf_type::<CFDictionary>(bounds_ptr) {
            continue;
        }
        // SAFETY: Verified `CFGetTypeID(bounds_ptr) == CFDictionary::type_id()` above.
        let bounds = unsafe { &*(bounds_ptr.cast::<CFDictionary>()) };
        let (Some(x), Some(y), Some(w), Some(h)) = (
            cf_dict_f64(bounds, "X"),
            cf_dict_f64(bounds, "Y"),
            cf_dict_f64(bounds, "Width"),
            cf_dict_f64(bounds, "Height"),
        ) else {
            continue;
        };
        if bounds_cover_monitor((x, y, w, h), rect) {
            return true;
        }
    }
    false
}

/// Pure helper: whether a window rect (in logical screen points) covers the monitor rect.
pub(crate) fn bounds_cover_monitor(
    (wx, wy, ww, wh): (f64, f64, f64, f64),
    (mx, my, mw, mh): (f64, f64, f64, f64),
) -> bool {
    const TOLERANCE: f64 = 4.0;
    mw > 0.0
        && mh > 0.0
        && wx <= mx + TOLERANCE
        && wy <= my + TOLERANCE
        && (wx + ww) >= (mx + mw - TOLERANCE)
        && (wy + wh) >= (my + mh - TOLERANCE)
}
