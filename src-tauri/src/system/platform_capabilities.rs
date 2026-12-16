//! Unified platform capability manifest exposed to the frontend via `get_platform_capabilities`.
//!
//! Windows reports full support for all existing modules. Non-Windows targets (macOS v1) report
//! Tier A capabilities as enabled and reserve Tier B / Tier C flags so the single frontend bundle
//! hides unsupported UI cleanly without per-view platform checks.

use serde::Serialize;

/// Capability flags reported by the native host for the active operating system.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformCapabilities {
    pub os: String,
    pub arch: String,
    pub media_control: bool,
    pub notebook_battery: bool,
    pub eye_care: bool,
    pub screenshot: bool,
    pub screen_recording: bool,
    pub window_topmost: bool,
    pub agent_todos_bridge: bool,
    pub qq_notifications: bool,
    pub wechat_reminders: bool,
    pub telegram_notifications: bool,
    pub office_im_notifications: bool,
    pub notification_capture: bool,
    pub external_storage: bool,
    pub device_battery: bool,
    pub wireless_battery: bool,
    pub music_plugins: bool,
    pub agent_claude_code: bool,
    pub agent_codex: bool,
    pub agent_cursor: bool,
    pub agent_antigravity: bool,
    pub agent_dsh: bool,
    pub agent_workbuddy: bool,
    pub agent_kimi_code: bool,
    pub agent_codebuddy: bool,
    pub agent_zcode: bool,
    pub agent_hermes: bool,
    pub agent_relay: bool,
    pub plugin_runtime: bool,
    pub plugin_market: bool,
    pub packaged_windows_plugins: bool,
    pub clipboard_auto_paste_authorized: bool,
}

/// Builds the capability manifest for a given OS and architecture.
pub fn platform_capabilities_for(os: &str, arch: &str) -> PlatformCapabilities {
    let is_windows = os == "windows";
    PlatformCapabilities {
        os: os.to_string(),
        arch: arch.to_string(),
        media_control: is_windows,
        notebook_battery: is_windows,
        eye_care: is_windows,
        screenshot: is_windows,
        screen_recording: is_windows,
        window_topmost: is_windows,
        agent_todos_bridge: is_windows,
        qq_notifications: is_windows,
        wechat_reminders: is_windows,
        telegram_notifications: is_windows,
        office_im_notifications: is_windows,
        notification_capture: is_windows,
        external_storage: is_windows,
        device_battery: is_windows,
        wireless_battery: is_windows,
        music_plugins: is_windows,
        agent_claude_code: true,
        agent_codex: true,
        agent_cursor: true,
        agent_antigravity: true,
        agent_dsh: is_windows,
        agent_workbuddy: is_windows,
        agent_kimi_code: is_windows,
        agent_codebuddy: is_windows,
        agent_zcode: is_windows,
        agent_hermes: is_windows,
        agent_relay: is_windows,
        plugin_runtime: true,
        plugin_market: true,
        packaged_windows_plugins: is_windows,
        clipboard_auto_paste_authorized: is_windows,
    }
}

/// Returns the current host's platform capability manifest.
#[tauri::command]
pub fn get_platform_capabilities() -> PlatformCapabilities {
    let capabilities = platform_capabilities_for(std::env::consts::OS, std::env::consts::ARCH);
    #[cfg(target_os = "macos")]
    let capabilities = PlatformCapabilities {
        clipboard_auto_paste_authorized:
            crate::platform::macos_clipboard::is_accessibility_trusted(),
        ..capabilities
    };
    capabilities
}

#[cfg(test)]
mod tests {
    use super::platform_capabilities_for;

    #[test]
    fn windows_reports_full_capabilities() {
        let caps = platform_capabilities_for("windows", "x86_64");
        assert_eq!(caps.os, "windows");
        assert_eq!(caps.arch, "x86_64");
        assert!(caps.media_control);
        assert!(caps.notebook_battery);
        assert!(caps.eye_care);
        assert!(caps.screenshot);
        assert!(caps.screen_recording);
        assert!(caps.window_topmost);
        assert!(caps.agent_todos_bridge);
        assert!(caps.qq_notifications);
        assert!(caps.wechat_reminders);
        assert!(caps.telegram_notifications);
        assert!(caps.office_im_notifications);
        assert!(caps.notification_capture);
        assert!(caps.external_storage);
        assert!(caps.device_battery);
        assert!(caps.wireless_battery);
        assert!(caps.music_plugins);
        assert!(caps.agent_claude_code);
        assert!(caps.agent_codex);
        assert!(caps.agent_cursor);
        assert!(caps.agent_antigravity);
        assert!(caps.agent_dsh);
        assert!(caps.agent_workbuddy);
        assert!(caps.agent_kimi_code);
        assert!(caps.agent_codebuddy);
        assert!(caps.agent_zcode);
        assert!(caps.agent_hermes);
        assert!(caps.agent_relay);
        assert!(caps.plugin_runtime);
        assert!(caps.plugin_market);
        assert!(caps.packaged_windows_plugins);
        assert!(caps.clipboard_auto_paste_authorized);
    }

    #[test]
    fn macos_v1_enables_tier_a_and_hides_tier_bc() {
        let caps = platform_capabilities_for("macos", "aarch64");
        assert_eq!(caps.os, "macos");
        assert_eq!(caps.arch, "aarch64");
        assert!(caps.agent_claude_code);
        assert!(caps.agent_codex);
        assert!(caps.agent_cursor);
        assert!(caps.agent_antigravity);
        assert!(caps.plugin_runtime);
        assert!(caps.plugin_market);

        assert!(!caps.media_control);
        assert!(!caps.notebook_battery);
        assert!(!caps.eye_care);
        assert!(!caps.screenshot);
        assert!(!caps.screen_recording);
        assert!(!caps.window_topmost);
        assert!(!caps.agent_todos_bridge);
        assert!(!caps.qq_notifications);
        assert!(!caps.wechat_reminders);
        assert!(!caps.telegram_notifications);
        assert!(!caps.office_im_notifications);
        assert!(!caps.notification_capture);
        assert!(!caps.external_storage);
        assert!(!caps.device_battery);
        assert!(!caps.wireless_battery);
        assert!(!caps.music_plugins);
        assert!(!caps.agent_dsh);
        assert!(!caps.agent_workbuddy);
        assert!(!caps.agent_kimi_code);
        assert!(!caps.agent_codebuddy);
        assert!(!caps.agent_zcode);
        assert!(!caps.agent_hermes);
        assert!(!caps.agent_relay);
        assert!(!caps.packaged_windows_plugins);
        assert!(!caps.clipboard_auto_paste_authorized);
    }
}
