//! Project plugin JSON export/import files chosen through the native dialog.

use std::{fs, path::Path};

use crate::{config_transfer, platform::FileType};

const MAX_PROJECTS_FILE_BYTES: usize = 5 * 1024 * 1024;

fn export_file_name(exported_at: &str) -> Result<String, String> {
    let date = exported_at
        .get(..10)
        .filter(|date| date.bytes().all(|byte| byte.is_ascii_digit() || byte == b'-'))
        .ok_or("Invalid export date")?;
    Ok(format!("fly-island-projects-{date}.json"))
}

#[tauri::command]
pub async fn export_projects_json(
    window: tauri::WebviewWindow,
    title: String,
    exported_at: String,
    content: String,
) -> Result<bool, String> {
    let name = export_file_name(&exported_at)?;
    if content.len() > MAX_PROJECTS_FILE_BYTES {
        return Err("Projects export is too large.".into());
    }
    let Some(path) = config_transfer::dialog(&window, Some(name), title, FileType::Json).await? else {
        return Ok(false);
    };
    tauri::async_runtime::spawn_blocking(move || {
        config_transfer::write_export(Path::new(&path), Some(content.as_bytes()))
    })
    .await
    .map_err(|error| error.to_string())??;
    Ok(true)
}

#[tauri::command]
pub async fn import_projects_json(
    window: tauri::WebviewWindow,
    title: String,
) -> Result<Option<String>, String> {
    let Some(path) = config_transfer::dialog(&window, None, title, FileType::Json).await? else {
        return Ok(None);
    };
    tauri::async_runtime::spawn_blocking(move || read_projects_file(Path::new(&path)))
        .await
        .map_err(|error| error.to_string())?
}

fn read_projects_file(path: &Path) -> Result<Option<String>, String> {
    let metadata = fs::symlink_metadata(path).map_err(|error| error.to_string())?;
    if !metadata.is_file() || crate::platform::is_link_or_reparse(&metadata) {
        return Err("Choose a regular JSON file.".into());
    }
    if metadata.len() > MAX_PROJECTS_FILE_BYTES as u64 {
        return Err("Projects file is too large.".into());
    }
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    if bytes.len() > MAX_PROJECTS_FILE_BYTES {
        return Err("Projects file is too large.".into());
    }
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|_| "Projects file is not valid UTF-8.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn export_name_uses_the_iso_date_prefix() {
        assert_eq!(
            export_file_name("2026-12-19T08:30:00.000Z").unwrap(),
            "fly-island-projects-2026-12-19.json"
        );
        assert!(export_file_name("../../bad").is_err());
        assert!(export_file_name("not-a-date").is_err());
    }

    #[test]
    fn reads_a_regular_json_file_and_rejects_missing_paths() {
        let dir = std::env::temp_dir().join(format!("fly-island-projects-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("backup.json");
        fs::write(&path, "{\"ok\":true}").unwrap();
        assert_eq!(read_projects_file(&path).unwrap(), Some("{\"ok\":true}".into()));
        assert!(read_projects_file(&dir.join("missing.json")).is_err());
        fs::remove_file(path).unwrap();
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn round_trips_the_native_utf8_limit_and_rejects_one_extra_byte() {
        let dir = std::env::temp_dir().join(format!("projects-limit-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let path = dir.join("limit.json");
        let mut json = format!(r#""{}""#, "测".repeat((MAX_PROJECTS_FILE_BYTES - 2) / 3));
        assert_eq!(json.len(), MAX_PROJECTS_FILE_BYTES);
        config_transfer::write_export(&path, Some(json.as_bytes())).unwrap();
        let loaded = read_projects_file(&path).unwrap().unwrap();
        assert!(loaded == json);
        json.push(' ');
        fs::write(&path, json).unwrap();
        assert_eq!(read_projects_file(&path).unwrap_err(), "Projects file is too large.");
        fs::remove_file(path).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
