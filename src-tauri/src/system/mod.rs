//! Windows integration: launch at startup, updater proxy and config, todo Markdown
//! export, folder picker, full-screen app detection, settings backups.

pub(crate) mod agent_todos;
pub(crate) mod dianguanjia_push;
#[cfg(windows)]
pub(crate) mod battery;
#[cfg(not(windows))]
#[path = "battery_stub.rs"]
pub(crate) mod battery;
#[cfg(windows)]
mod browser_apps;
pub(crate) mod folder_dialog;
pub(crate) mod fonts;
#[cfg(windows)]
pub(crate) mod fullscreen;
#[cfg(target_os = "macos")]
#[path = "fullscreen_macos.rs"]
pub(crate) mod fullscreen;
#[cfg(not(any(windows, target_os = "macos")))]
#[path = "fullscreen_stub.rs"]
pub(crate) mod fullscreen;
pub(crate) mod github_sources;
pub(crate) mod platform_capabilities;
#[cfg(windows)]
mod fullscreen_hold;
pub(crate) mod projects_transfer;
pub(crate) mod theme_file;
pub(crate) mod startup;
pub(crate) mod todo_cloud_sync;
pub(crate) mod todo_export;
pub(crate) mod todo_icon;
pub(crate) mod todo_sync;
pub(crate) mod update_channel;
pub(crate) mod updater;
pub(crate) mod window_focus;

use std::path::PathBuf;

#[cfg(windows)]
pub(crate) const CREATE_NO_WINDOW: u32 = 0x08000000;

pub(crate) fn windows_home_dir() -> Result<PathBuf, String> {
    crate::platform::home_dir()
}

/// This module's Tauri commands. `lib.rs` chains every module's list into one
/// `generate_handler!`, so adding a command only touches this file.
macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::system::agent_todos::agent_todo_revision,
            crate::system::agent_todos::sync_agent_todos,
            crate::system::battery::get_notebook_battery,
            crate::system::todo_export::save_todo_markdown,
            crate::system::todo_export::get_default_todo_save_directory,
            crate::system::todo_icon::save_todo_icon_template,
            crate::system::projects_transfer::export_projects_json,
            crate::system::projects_transfer::import_projects_json,
            crate::system::todo_cloud_sync::todo_sync_status,
            crate::system::todo_cloud_sync::todo_sync_register,
            crate::system::todo_cloud_sync::todo_sync_login,
            crate::system::todo_cloud_sync::todo_sync_logout,
            crate::system::todo_cloud_sync::todo_sync_fetch,
            crate::system::todo_cloud_sync::todo_sync_push,
            crate::system::todo_cloud_sync::todo_sync_mobile_access,
            crate::system::todo_cloud_sync::todo_sync_mobile_revoke_access,
            crate::system::todo_cloud_sync::todo_sync_mobile_devices,
            crate::system::todo_cloud_sync::todo_sync_mobile_revoke_device,
            crate::system::dianguanjia_push::dianguanjia_snapshot,
            crate::system::dianguanjia_push::dianguanjia_set_enabled,
            crate::system::dianguanjia_push::dianguanjia_reconnect,
            crate::system::dianguanjia_push::dianguanjia_open_url,
            crate::system::todo_sync::read_todo_markdown,
            crate::system::todo_sync::save_todo_markdown_if_unchanged,
            crate::system::folder_dialog::pick_folder,
            crate::system::fonts::list_installed_fonts,
            crate::system::platform_capabilities::get_platform_capabilities,
            crate::system::fullscreen::get_foreground_fullscreen,
            crate::system::startup::get_launch_at_startup,
            crate::system::startup::set_launch_at_startup,
            crate::system::startup::is_launch_at_startup_disabled,
            crate::system::startup::is_autostart_launch,
            crate::system::updater::get_updater_proxy,
            crate::system::updater::updater_configured,
            crate::system::update_channel::updater_check,
            crate::system::update_channel::updater_download,
            crate::system::update_channel::updater_install,
            crate::system::theme_file::save_theme_file,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;
