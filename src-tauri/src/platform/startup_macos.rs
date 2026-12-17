//! macOS launch-at-startup adapter:
//! - Inside a `.app` bundle, uses Apple's modern `SMAppService.mainAppService`
//!   (`ServiceManagement.framework`, macOS 13+) so Login Items reflect System Settings
//!   and `is_disabled_by_system()` detects `SMAppServiceStatusRequiresApproval`.
//! - For bare non-bundle dev binaries (`pnpm tauri dev` / `--no-bundle`), falls back to
//!   a per-user LaunchAgent plist in the isolated `com.ngyisland.shell.dev` namespace.

use std::{
    fs,
    path::{Path, PathBuf},
};

use objc2::{
    msg_send,
    rc::autoreleasepool,
    runtime::{AnyClass, AnyObject},
};

#[link(name = "ServiceManagement", kind = "framework")]
extern "C" {}

const LABEL: &str = "com.ngyisland.shell.dev";
const AUTOSTART_ARG: &str = "--autostart";

const SM_STATUS_NOT_REGISTERED: isize = 0;
const SM_STATUS_ENABLED: isize = 1;
const SM_STATUS_REQUIRES_APPROVAL: isize = 2;

/// True when `executable` lives at `<App>.app/Contents/MacOS/<binary>`.
pub(crate) fn is_app_bundle_executable(executable: &Path) -> bool {
    let Some(macos_dir) = executable.parent() else {
        return false;
    };
    if macos_dir.file_name().and_then(|name| name.to_str()) != Some("MacOS") {
        return false;
    }
    let Some(contents_dir) = macos_dir.parent() else {
        return false;
    };
    if contents_dir.file_name().and_then(|name| name.to_str()) != Some("Contents") {
        return false;
    }
    contents_dir
        .parent()
        .and_then(|bundle| bundle.extension())
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("app"))
}

fn running_in_app_bundle() -> bool {
    std::env::current_exe()
        .ok()
        .is_some_and(|path| is_app_bundle_executable(&path))
}

fn sm_status_is_enabled(status: isize) -> bool {
    matches!(status, SM_STATUS_ENABLED | SM_STATUS_REQUIRES_APPROVAL)
}

fn sm_status_requires_approval(status: isize) -> bool {
    status == SM_STATUS_REQUIRES_APPROVAL
}

fn main_app_service_status() -> Option<isize> {
    autoreleasepool(|_| {
        let cls = AnyClass::get(c"SMAppService")?;
        // SAFETY: `SMAppService.mainAppService` is a thread-safe class property on macOS 13+
        // returning an autoreleased `SMAppService*` whose `status` property is an `NSInteger`.
        unsafe {
            let service: *mut AnyObject = msg_send![cls, mainAppService];
            if service.is_null() {
                return None;
            }
            let status: isize = msg_send![service, status];
            Some(status)
        }
    })
}

fn set_main_app_service_enabled(enabled: bool) -> Result<(), String> {
    autoreleasepool(|_| {
        let cls = AnyClass::get(c"SMAppService")
            .ok_or_else(|| "SMAppService is unavailable on this macOS version.".to_string())?;
        // SAFETY: `mainAppService` returns a valid `SMAppService` instance; `registerAndReturnError:`
        // and `unregisterAndReturnError:` accept a nullable `NSError**` out-parameter and return BOOL.
        unsafe {
            let service: *mut AnyObject = msg_send![cls, mainAppService];
            if service.is_null() {
                return Err("SMAppService.mainAppService returned null.".to_string());
            }
            let status: isize = msg_send![service, status];
            if enabled && sm_status_is_enabled(status) {
                return Ok(());
            }
            if !enabled && status == SM_STATUS_NOT_REGISTERED {
                return Ok(());
            }
            let mut err: *mut AnyObject = std::ptr::null_mut();
            let ok: bool = if enabled {
                msg_send![service, registerAndReturnError: &mut err]
            } else {
                msg_send![service, unregisterAndReturnError: &mut err]
            };
            if ok {
                Ok(())
            } else {
                Err(describe_ns_error(err, enabled))
            }
        }
    })
}

/// Extracts a readable error string from an autoreleased `NSError*` if non-null.
///
/// # Safety
/// `err` must be null or point to a valid `NSError` Objective-C object within an active autorelease pool.
unsafe fn describe_ns_error(err: *mut AnyObject, enabled: bool) -> String {
    let action = if enabled { "register" } else { "unregister" };
    if err.is_null() {
        return format!("Failed to {action} macOS Login Item via SMAppService.");
    }
    // SAFETY: Caller guarantees `err` is a non-null `NSError*`; `localizedDescription` returns an `NSString*`.
    let desc: *mut AnyObject = unsafe { msg_send![err, localizedDescription] };
    if desc.is_null() {
        return format!("Failed to {action} macOS Login Item via SMAppService.");
    }
    // SAFETY: `desc` is a non-null `NSString*`; `UTF8String` returns a NUL-terminated UTF-8 buffer.
    let utf8: *const std::ffi::c_char = unsafe { msg_send![desc, UTF8String] };
    if utf8.is_null() {
        return format!("Failed to {action} macOS Login Item via SMAppService.");
    }
    // SAFETY: `utf8` is a valid NUL-terminated C string owned by the autoreleased `NSString`.
    let message = unsafe { std::ffi::CStr::from_ptr(utf8) }.to_string_lossy();
    format!("Failed to {action} macOS Login Item: {message}")
}

fn plist_path() -> Result<PathBuf, String> {
    let home = super::home_dir()?;
    Ok(home
        .join("Library")
        .join("LaunchAgents")
        .join(format!("{LABEL}.plist")))
}

fn xml_escape(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&apos;"),
            _ => escaped.push(ch),
        }
    }
    escaped
}

pub(crate) fn render_plist(executable: &Path) -> String {
    let exec = xml_escape(&executable.to_string_lossy());
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{exec}</string>
    <string>{AUTOSTART_ARG}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>ProcessType</key>
  <string>Interactive</string>
</dict>
</plist>
"#
    )
}

fn remove_legacy_plist() -> Result<(), String> {
    let path = plist_path()?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Failed to remove LaunchAgent plist: {error}")),
    }
}

pub(crate) fn is_enabled() -> Result<bool, String> {
    if running_in_app_bundle() {
        if let Some(status) = main_app_service_status() {
            return Ok(sm_status_is_enabled(status));
        }
    }
    let path = plist_path()?;
    Ok(path.is_file())
}

pub(crate) fn is_disabled_by_system() -> bool {
    if !running_in_app_bundle() {
        return false;
    }
    main_app_service_status().is_some_and(sm_status_requires_approval)
}

pub(crate) fn set_enabled(enabled: bool) -> Result<(), String> {
    if running_in_app_bundle() {
        set_main_app_service_enabled(enabled)?;
        // Clean up any older dev LaunchAgent plist so the app never launches twice.
        let _ = remove_legacy_plist();
        return Ok(());
    }
    let path = plist_path()?;
    if enabled {
        let executable = std::env::current_exe()
            .map_err(|error| format!("Failed to resolve current executable: {error}"))?;
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|error| format!("Failed to create LaunchAgents directory: {error}"))?;
        }
        let content = render_plist(&executable);
        let temp = path.with_extension("plist.tmp");
        fs::write(&temp, content)
            .and_then(|()| fs::rename(&temp, &path))
            .map_err(|error| format!("Failed to write LaunchAgent plist: {error}"))?;
    } else {
        remove_legacy_plist()?;
    }
    Ok(())
}

pub(crate) fn repair_registration() {
    if running_in_app_bundle() {
        return;
    }
    let Ok(path) = plist_path() else {
        return;
    };
    if !path.is_file() {
        return;
    }
    let Ok(current) = std::env::current_exe() else {
        return;
    };
    let expected = render_plist(&current);
    if fs::read_to_string(&path).ok().as_deref() != Some(expected.as_str()) {
        let _ = set_enabled(true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_app_bundle_executables_only() {
        assert!(is_app_bundle_executable(Path::new(
            "/Applications/ngy-island.app/Contents/MacOS/ngy-island"
        )));
        assert!(!is_app_bundle_executable(Path::new(
            "/Users/dev/NGY-Island/src-tauri/target/release/ngy-island"
        )));
        assert!(!is_app_bundle_executable(Path::new("/usr/local/bin/ngy-island")));
    }

    #[test]
    fn maps_sm_app_service_statuses_accurately() {
        assert!(!sm_status_is_enabled(SM_STATUS_NOT_REGISTERED));
        assert!(sm_status_is_enabled(SM_STATUS_ENABLED));
        assert!(sm_status_is_enabled(SM_STATUS_REQUIRES_APPROVAL));
        assert!(!sm_status_is_enabled(3));
        assert!(sm_status_requires_approval(SM_STATUS_REQUIRES_APPROVAL));
        assert!(!sm_status_requires_approval(SM_STATUS_ENABLED));
    }

    #[test]
    fn renders_valid_plist_with_escaped_path_and_autostart_arg() {
        let plist = render_plist(Path::new("/Applications/NGY & Island.app/Contents/MacOS/ngy-island"));
        assert!(plist.contains("<string>com.ngyisland.shell.dev</string>"));
        assert!(plist.contains("NGY &amp; Island.app"));
        assert!(plist.contains("<string>--autostart</string>"));
        assert!(plist.contains("<key>RunAtLoad</key>"));
    }
}
