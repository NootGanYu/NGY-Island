//! The shared island account and HTTPS calls to the self-hosted service.
//! Text data is stored on the server; HTTPS protects transport.

mod client;
mod mobile;
mod session;
mod session_store;

use serde::Serialize;
use tauri::AppHandle;

use mobile::{MobileAccessStatus, MobileDevicesEnvelope};
pub(crate) use session::StoredSession;
use session::SessionInfo;
pub(crate) use session_store::init_session_store;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoSyncFetchResult {
    pub changed: bool,
    pub revision: u64,
    pub updated_at: Option<i64>,
    pub data: Option<serde_json::Value>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoSyncPushResult {
    pub status: &'static str,
    pub revision: u64,
    pub updated_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<serde_json::Value>,
}

pub(crate) async fn load_current_session() -> Result<Option<StoredSession>, String> {
    Ok(load_session(false).await?.session)
}

pub(crate) async fn invalidate_session(expired: StoredSession) {
    clear_invalid_session(expired).await;
}

async fn load_session(interactive: bool) -> Result<session::SessionRead, String> {
    tauri::async_runtime::spawn_blocking(move || session::read_session(interactive))
        .await
        .map_err(|_| "todo-sync:storage".to_string())?
}

async fn sign_in(
    app: &AppHandle,
    server_url: String,
    auth: client::AuthSession,
) -> Result<SessionInfo, String> {
    let session = StoredSession {
        server_url,
        email: auth.email,
        user_id: auth.user_id,
        token: auth.token,
    };
    let info = tauri::async_runtime::spawn_blocking(move || session::write_session(session))
        .await
        .map_err(|_| "todo-sync:storage".to_string())??;
    super::dianguanjia_push::on_session_changed(app);
    Ok(info)
}

async fn require_session() -> Result<StoredSession, String> {
    load_current_session()
        .await?
        .ok_or_else(|| "todo-sync:not_signed_in".to_string())
}

async fn clear_invalid_session(expired: StoredSession) {
    let _ = tauri::async_runtime::spawn_blocking(move || session::invalidate(&expired)).await;
}

#[tauri::command]
pub async fn todo_sync_status(
    app: AppHandle,
    interactive: Option<bool>,
    cached_only: Option<bool>,
) -> Result<Option<SessionInfo>, String> {
    if cached_only.unwrap_or(false) {
        return tauri::async_runtime::spawn_blocking(session::cached_info)
            .await
            .map_err(|_| "todo-sync:storage".to_string())?;
    }
    let read = load_session(interactive.unwrap_or(false)).await?;
    if read.resumed {
        // Credential access can be restored even with cross-device sync switched off.
        super::dianguanjia_push::on_session_changed(&app);
    }
    Ok(read.info())
}

#[tauri::command]
pub async fn todo_sync_register(
    app: AppHandle,
    server_url: String,
    email: String,
    password: String,
    invite_code: String,
) -> Result<SessionInfo, String> {
    let base_url = client::normalize_server_url(&server_url)?;
    let http = client::http_client()?;
    let auth = client::register(&http, &base_url, email.trim(), &password, &invite_code).await?;
    sign_in(&app, base_url, auth).await
}

#[tauri::command]
pub async fn todo_sync_login(
    app: AppHandle,
    server_url: String,
    email: String,
    password: String,
) -> Result<SessionInfo, String> {
    let base_url = client::normalize_server_url(&server_url)?;
    let http = client::http_client()?;
    let auth = client::login(&http, &base_url, email.trim(), &password).await?;
    sign_in(&app, base_url, auth).await
}

#[tauri::command]
pub async fn todo_sync_logout(app: AppHandle) -> Result<(), String> {
    // Drop local credentials first so logout still works offline and in-flight sync stops.
    let session = tauri::async_runtime::spawn_blocking(session::logout)
        .await
        .map_err(|_| "todo-sync:storage".to_string())?;
    super::dianguanjia_push::on_session_changed(&app);
    if let Some(session) = session? {
        if let Ok(http) = client::http_client() {
            tauri::async_runtime::spawn(async move {
                let _ = client::logout(&http, &session).await;
            });
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn todo_sync_fetch(
    since_revision: u64,
    account_key: Option<String>,
) -> Result<TodoSyncFetchResult, String> {
    let session = require_session().await?;
    // A settings window can switch accounts while the island is merging a document.
    if account_key.is_some_and(|key| key != format!("{}#{}", session.server_url, session.user_id)) {
        return Err("todo-sync:cancelled".to_string());
    }
    let http = client::http_client()?;
    match client::fetch(&http, &session, since_revision).await {
        Ok(result) => Ok(TodoSyncFetchResult {
            changed: result.changed,
            revision: result.revision,
            updated_at: result.updated_at,
            data: result.data,
        }),
        Err(error) => {
            if error == "todo-sync:unauthorized" {
                clear_invalid_session(session).await;
            }
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn todo_sync_push(
    base_revision: u64,
    data: serde_json::Value,
    account_key: Option<String>,
) -> Result<TodoSyncPushResult, String> {
    let session = require_session().await?;
    // A settings window can switch accounts while the island is merging a document.
    if account_key.is_some_and(|key| key != format!("{}#{}", session.server_url, session.user_id)) {
        return Err("todo-sync:cancelled".to_string());
    }
    let http = client::http_client()?;
    match client::push(&http, &session, base_revision, data).await {
        Ok(client::PushResponse::Saved {
            revision,
            updated_at,
        }) => Ok(TodoSyncPushResult {
            status: "saved",
            revision,
            updated_at: Some(updated_at),
            data: None,
        }),
        Ok(client::PushResponse::Conflict {
            revision,
            updated_at,
            data,
        }) => Ok(TodoSyncPushResult {
            status: "conflict",
            revision,
            updated_at,
            data: Some(data),
        }),
        Err(error) => {
            if error == "todo-sync:unauthorized" {
                clear_invalid_session(session).await;
            }
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn todo_sync_mobile_access(
    account_key: Option<String>,
) -> Result<MobileAccessStatus, String> {
    let session = require_session().await?;
    if account_key.is_some_and(|key| key != format!("{}#{}", session.server_url, session.user_id)) {
        return Err("todo-sync:cancelled".to_string());
    }
    let http = client::http_client()?;
    match mobile::fetch_access(&http, &session).await {
        Ok(status) if load_current_session().await?.as_ref() == Some(&session) => Ok(status),
        Ok(_) => Err("todo-sync:cancelled".to_string()),
        Err(error) => {
            if error == "todo-sync:unauthorized" {
                clear_invalid_session(session).await;
            }
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn todo_sync_mobile_revoke_access(
    account_key: Option<String>,
) -> Result<(), String> {
    let session = require_session().await?;
    if account_key.is_some_and(|key| key != format!("{}#{}", session.server_url, session.user_id)) {
        return Err("todo-sync:cancelled".to_string());
    }
    let http = client::http_client()?;
    match mobile::revoke_access(&http, &session).await {
        Ok(()) => Ok(()),
        Err(error) => {
            if error == "todo-sync:unauthorized" {
                clear_invalid_session(session).await;
            }
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn todo_sync_mobile_devices(
    account_key: Option<String>,
) -> Result<MobileDevicesEnvelope, String> {
    let session = require_session().await?;
    if account_key.is_some_and(|key| key != format!("{}#{}", session.server_url, session.user_id)) {
        return Err("todo-sync:cancelled".to_string());
    }
    let http = client::http_client()?;
    match mobile::fetch_devices(&http, &session).await {
        Ok(devices) if load_current_session().await?.as_ref() == Some(&session) => Ok(devices),
        Ok(_) => Err("todo-sync:cancelled".to_string()),
        Err(error) => {
            if error == "todo-sync:unauthorized" {
                clear_invalid_session(session).await;
            }
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn todo_sync_mobile_revoke_device(
    install_id: String,
    account_key: Option<String>,
) -> Result<(), String> {
    let session = require_session().await?;
    if account_key.is_some_and(|key| key != format!("{}#{}", session.server_url, session.user_id)) {
        return Err("todo-sync:cancelled".to_string());
    }
    let http = client::http_client()?;
    match mobile::revoke_device(&http, &session, &install_id).await {
        Ok(()) => Ok(()),
        Err(error) => {
            if error == "todo-sync:unauthorized" {
                clear_invalid_session(session).await;
            }
            Err(error)
        }
    }
}

#[cfg(test)]
#[path = "tests.rs"]
mod tests;
