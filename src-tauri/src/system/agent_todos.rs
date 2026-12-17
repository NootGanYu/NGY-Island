//! Optional Windows bridge. The installed CLI and the island share the same GoldTodo database.
use std::{fs, path::PathBuf, process::Stdio, time::Duration};
use tauri::{AppHandle, Manager};
use tokio::{io::AsyncWriteExt, process::Command, time::timeout};

fn directory(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|dir| dir.join("todo-bridge"))
        .map_err(|error| error.to_string())
}

const NODE_EXE: &str = if cfg!(windows) { "node.exe" } else { "node" };

// The marker contains no task data. Never start a worker for an idle poll.
#[tauri::command]
pub async fn agent_todo_revision(app: AppHandle) -> Result<Option<String>, String> {
    let dir = directory(&app)?;
    if !dir.join("ngy-todo.cjs").is_file() || !dir.join(NODE_EXE).is_file() {
        return Ok(None);
    }
    match fs::read_to_string(dir.join("revision")) {
        Ok(value) => Ok(Some(value)),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(Some(String::new())),
        Err(err) => Err(err.to_string()),
    }
}

#[tauri::command]
pub async fn sync_agent_todos(window: tauri::WebviewWindow, input: String) -> Result<String, String> {
    if window.label() != "main" || input.len() > 16 * 1024 * 1024 {
        return Err("Invalid todo sync request".to_owned());
    }
    let dir = directory(window.app_handle())?;
    let mut command = Command::new(dir.join(NODE_EXE));
    command
        .arg(dir.join("ngy-todo.cjs"))
        .arg("--island-sync")
        .current_dir(dir)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .kill_on_drop(true)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    crate::platform::configure_background_tokio_command(&mut command);
    let result = timeout(Duration::from_secs(20), async {
        let mut child = command.spawn().map_err(|err| err.to_string())?;
        let mut stdin = child.stdin.take().ok_or("Todo sync input unavailable")?;
        stdin.write_all(input.as_bytes()).await.map_err(|err| err.to_string())?;
        drop(stdin);
        child.wait_with_output().await.map_err(|err| err.to_string())
    })
    .await
    .map_err(|_| "Todo sync timed out".to_string())??;
    if !result.status.success() {
        return Err(format!("Local todo sync failed ({})", result.status));
    }
    String::from_utf8(result.stdout).map_err(|err| err.to_string())
}
