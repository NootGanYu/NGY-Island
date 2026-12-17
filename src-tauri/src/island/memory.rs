use tauri::WebviewWindow;

#[tauri::command]
pub fn set_island_webview_memory_low(
    window: WebviewWindow,
    low: bool,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        crate::win32::webview_memory::set_low(&window, low)
    }
    #[cfg(not(windows))]
    {
        let _ = (window, low);
        Ok(())
    }
}
