//! macOS clipboard change-count polling, file URL writes, and opt-in
//! Accessibility-gated auto-paste back to the previously active app.

use std::{process::Command, thread, time::Duration};

use objc2::runtime::ProtocolObject;
use objc2_app_kit::NSPasteboard;
use objc2_core_graphics::{
    CGEvent, CGEventFlags, CGEventSource, CGEventSourceStateID, CGEventTapLocation,
};
use objc2_foundation::{NSArray, NSString, NSURL};
use tauri::WebviewWindow;

const KVK_ANSI_V: u16 = 0x09;
const ACCESSIBILITY_SETTINGS_URL: &str =
    "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    /// Read-only Accessibility trust check; NEVER triggers a system TCC prompt.
    fn AXIsProcessTrusted() -> bool;
}

/// Returns `NSPasteboard.generalPasteboard().changeCount()`.
/// Calling this does not fetch clipboard contents and requires zero permissions.
pub(crate) fn pasteboard_change_count() -> isize {
    let pasteboard = NSPasteboard::generalPasteboard();
    pasteboard.changeCount()
}

/// Returns whether the process currently has macOS Accessibility permission.
/// Never prompts the user.
pub(crate) fn is_accessibility_trusted() -> bool {
    // SAFETY: `AXIsProcessTrusted` is a thread-safe C function with no arguments
    // that returns a boolean indicating Accessibility trust status.
    unsafe { AXIsProcessTrusted() }
}

/// Opens macOS System Settings -> Privacy & Security -> Accessibility.
pub(crate) fn open_accessibility_settings() -> Result<(), String> {
    let status = Command::new("open")
        .arg(ACCESSIBILITY_SETTINGS_URL)
        .status()
        .map_err(|error| format!("无法打开系统设置：{error}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("打开系统设置失败 (exit {status})"))
    }
}

/// Writes local file paths to `NSPasteboard` as `NSURL` file objects so Finder
/// and other macOS apps accept Cmd+V as real files.
pub(crate) fn write_file_urls(paths: &[String]) -> Result<(), String> {
    if paths.is_empty() {
        return Err("没有可复制的文件路径。".to_string());
    }
    let urls: Vec<_> = paths
        .iter()
        .map(|path| {
            let ns_path = NSString::from_str(path);
            let url = NSURL::fileURLWithPath(&ns_path);
            ProtocolObject::from_retained(url)
        })
        .collect();
    let array = NSArray::from_retained_slice(&urls);
    let pasteboard = NSPasteboard::generalPasteboard();
    pasteboard.clearContents();
    if pasteboard.writeObjects(&array) {
        Ok(())
    } else {
        Err("无法将文件写入系统剪贴板。".to_string())
    }
}

/// Attempts to paste the current clipboard contents into the previously active
/// application via Cmd+V. Returns `Ok(false)` when Accessibility permission is
/// not granted (safe degradation to copy-only, zero TCC prompts) and returns
/// `Err` if no external previous application could be activated (so Cmd+V is
/// never sent back into NGY-Island itself).
pub(crate) fn paste_to_previous_app(window: &WebviewWindow) -> Result<bool, String> {
    if !is_accessibility_trusted() {
        return Ok(false);
    }

    if !super::macos_panel::activate_previous_app(window) {
        return Err("未能切回原应用，已保留在剪贴板中。".to_string());
    }
    thread::sleep(Duration::from_millis(65));

    let source = CGEventSource::new(CGEventSourceStateID::HIDSystemState);
    let key_down = CGEvent::new_keyboard_event(source.as_deref(), KVK_ANSI_V, true)
        .ok_or_else(|| "无法创建按键按下事件。".to_string())?;
    CGEvent::set_flags(Some(&key_down), CGEventFlags::MaskCommand);

    let key_up = CGEvent::new_keyboard_event(source.as_deref(), KVK_ANSI_V, false)
        .ok_or_else(|| "无法创建按键抬起事件。".to_string())?;
    CGEvent::set_flags(Some(&key_up), CGEventFlags::MaskCommand);

    CGEvent::post(CGEventTapLocation::HIDEventTap, Some(&key_down));
    CGEvent::post(CGEventTapLocation::HIDEventTap, Some(&key_up));
    Ok(true)
}
