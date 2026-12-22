//! Dianguanjia built-in native plugin: Tauri commands, SSE subscription lifecycle, and safe link opener.

mod client;
mod service;
pub mod types;

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

pub use types::DianguanjiaStateSnapshot;

#[tauri::command]
pub async fn dianguanjia_snapshot() -> Result<DianguanjiaStateSnapshot, String> {
    Ok(service::current_snapshot())
}

#[tauri::command]
pub async fn dianguanjia_set_enabled(
    app: AppHandle,
    enabled: bool,
) -> Result<DianguanjiaStateSnapshot, String> {
    Ok(service::set_enabled(&app, enabled))
}

#[tauri::command]
pub async fn dianguanjia_reconnect(app: AppHandle) -> Result<DianguanjiaStateSnapshot, String> {
    Ok(service::reconnect(&app))
}

#[tauri::command]
pub async fn dianguanjia_open_url(app: AppHandle, url: String) -> Result<(), String> {
    let safe_url = types::validate_https_url(&url)?;
    app.opener()
        .open_url(safe_url, None::<&str>)
        .map_err(|error| error.to_string())
}

pub(crate) fn on_session_changed(app: &AppHandle) {
    service::on_session_changed(app);
}

pub(crate) fn shutdown() {
    service::shutdown();
}

#[cfg(test)]
#[path = "tests.rs"]
mod tests;
