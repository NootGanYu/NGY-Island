//! Daily todo Markdown export and its default directory.

use serde::Serialize;
use std::{fs, path::PathBuf};

#[cfg(not(target_os = "macos"))]
use super::windows_home_dir;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveTodoMarkdownResult {
    pub(super) file_path: String,
}

#[tauri::command]
pub fn save_todo_markdown(
    directory: String,
    date: String,
    content: String,
) -> Result<SaveTodoMarkdownResult, String> {
    let directory = directory.trim();

    if directory.is_empty() {
        return Err("Todo save path is empty.".to_string());
    }

    let directory_path = PathBuf::from(directory);
    if !directory_path.is_absolute()
        || directory_path
            .components()
            .any(|component| matches!(component, std::path::Component::ParentDir))
    {
        return Err("Todo save path must be an absolute folder path without '..'.".to_string());
    }

    if !date.chars().all(|ch| ch.is_ascii_digit() || ch == '-') {
        return Err("Todo date contains invalid filename characters.".to_string());
    }

    fs::create_dir_all(&directory_path).map_err(|error| error.to_string())?;

    let file_path = directory_path.join(format!("{date}.md"));
    fs::write(&file_path, content).map_err(|error| error.to_string())?;

    Ok(SaveTodoMarkdownResult {
        file_path: file_path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub fn get_default_todo_save_directory(app: tauri::AppHandle) -> Result<String, String> {
    // macOS protects ~/Documents behind a Files & Folders TCC prompt. Keeping the default
    // inside the app's own data folder keeps a fresh launch zero-prompt; the user can still
    // choose any folder from Settings.
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let base = app.path().app_data_dir().map_err(|error| error.to_string())?;
        Ok(base.join("markdown").to_string_lossy().to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        let home_dir = windows_home_dir()?;
        let documents = home_dir.join("Documents");
        let folder = documents.join("ngy-island");
        Ok(folder.to_string_lossy().to_string())
    }
}
