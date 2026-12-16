//! `pick_folder`: the native folder picker for any settings field that takes a
//! directory (todo Markdown folder, and later others).

/// Opens the Windows folder picker over the calling window. Resolves to the
/// chosen folder, `None` when cancelled, or an error message.
#[tauri::command]
pub async fn pick_folder(
    window: tauri::WebviewWindow,
    initial_directory: Option<String>,
    title: Option<String>,
) -> Result<Option<String>, String> {
    crate::platform::pick_folder(&window, initial_directory, title).await
}
