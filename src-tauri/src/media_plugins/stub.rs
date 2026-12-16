//! Safe non-Windows fallback for Windows music player plugin management (Tier C).

use serde::Serialize;
use serde_json::{json, Value};

#[derive(Debug, Serialize)]
pub(crate) struct PluginError {
    pub(super) kind: &'static str,
    detail: String,
}

impl PluginError {
    fn unsupported() -> Self {
        Self {
            kind: "Unsupported",
            detail: "Music player plugins are only supported on Windows.".into(),
        }
    }
}

#[tauri::command]
pub(crate) async fn netease_plugin_status() -> Result<Value, PluginError> {
    Ok(json!({
        "state": "none",
        "supported": false,
        "tested": false,
        "version": null,
        "arch": null,
        "installDir": null,
        "running": false,
        "legacyInfLink": false,
        "pluginDir": null,
    }))
}

#[tauri::command]
pub(crate) async fn install_netease_plugin() -> Result<Value, PluginError> {
    Err(PluginError::unsupported())
}

#[tauri::command]
pub(crate) async fn uninstall_netease_plugin() -> Result<Value, PluginError> {
    Err(PluginError::unsupported())
}

#[tauri::command]
pub(crate) async fn prepare_netease_manual_install() -> Result<Value, PluginError> {
    Err(PluginError::unsupported())
}

#[tauri::command]
pub(crate) async fn close_netease() -> Result<(), PluginError> {
    Err(PluginError::unsupported())
}

pub(crate) fn handle_startup() {}

#[cfg_attr(not(test), expect(dead_code, reason = "Windows media_plugins diagnostic contract"))]
pub(crate) fn diagnostic_state(_directory: &std::path::Path) -> &'static str {
    "unsupported"
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::media_plugins::netease_plugin_status,
            crate::media_plugins::install_netease_plugin,
            crate::media_plugins::uninstall_netease_plugin,
            crate::media_plugins::close_netease,
            crate::media_plugins::prepare_netease_manual_install,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn netease_plugin_commands_report_unsupported() {
        assert_eq!(diagnostic_state(std::path::Path::new(".")), "unsupported");
        let status = tauri::async_runtime::block_on(netease_plugin_status()).unwrap();
        assert_eq!(status["supported"], false);
        assert_eq!(
            tauri::async_runtime::block_on(install_netease_plugin())
                .unwrap_err()
                .kind,
            "Unsupported"
        );
    }
}
