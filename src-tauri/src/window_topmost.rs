#[cfg(windows)]
use tauri::AppHandle;

#[cfg(windows)]
use crate::{clipboard_history::parse_shortcut_binding, win32::window_topmost};

#[cfg(windows)]
#[tauri::command]
pub(crate) async fn configure_window_topmost(
    app: AppHandle,
    enabled: bool,
    shortcut: String,
    options: window_topmost::Options,
) -> Result<(), String> {
    let binding = if enabled && !shortcut.trim().is_empty() {
        Some(parse_shortcut_binding(&shortcut).ok_or("invalid")?)
    } else {
        None
    };
    on_main(&app, move || window_topmost::configure(binding, options)).await
}

#[cfg(not(windows))]
#[tauri::command]
pub(crate) async fn configure_window_topmost() -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
#[tauri::command]
pub(crate) async fn clear_window_topmost(app: AppHandle) -> Result<(), String> {
    on_main(&app, window_topmost::clear).await
}

#[cfg(not(windows))]
#[tauri::command]
pub(crate) async fn clear_window_topmost() -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
#[tauri::command]
pub(crate) async fn list_window_topmost_apps() -> Result<Vec<crate::win32::desktop_apps::DesktopApp>, String> {
    tauri::async_runtime::spawn_blocking(crate::win32::desktop_apps::list)
        .await
        .map_err(|_| "unavailable".to_owned())
}

#[cfg(not(windows))]
#[tauri::command]
pub(crate) async fn list_window_topmost_apps() -> Result<Vec<serde_json::Value>, String> {
    Ok(Vec::new())
}

#[cfg(windows)]
async fn on_main(
    app: &AppHandle,
    action: impl FnOnce() -> Result<(), &'static str> + Send + 'static,
) -> Result<(), String> {
    let (send, receive) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = send.send(action());
    })
    .map_err(|_| "unavailable")?;
    receive.await.map_err(|_| "unavailable")?.map_err(str::to_owned)
}

pub(crate) fn shutdown() {
    #[cfg(windows)]
    window_topmost::shutdown();
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([
            $($done)*
            crate::window_topmost::configure_window_topmost,
            crate::window_topmost::clear_window_topmost,
            crate::window_topmost::list_window_topmost_apps,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(all(test, not(windows)))]
mod tests {
    use super::*;

    #[test]
    fn window_topmost_stub_is_noop() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(configure_window_topmost()).is_ok());
        assert!(rt.block_on(clear_window_topmost()).is_ok());
        assert!(rt.block_on(list_window_topmost_apps()).unwrap().is_empty());
    }
}
