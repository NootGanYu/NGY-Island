//! Desktop-managed WeChat Mini Program authorization API client.

use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};

use super::client::{auth_headers, endpoint, map_error, network_error, read_body};
use super::session::StoredSession;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileAccessStatus {
    pub server_enabled: bool,
    pub eligible: bool,
    pub enabled: bool,
    pub block_reason: Option<String>,
    pub active_sessions: u64,
    pub timezone: String,
}

pub async fn fetch_access(
    client: &Client,
    session: &StoredSession,
) -> Result<MobileAccessStatus, String> {
    let response = client
        .get(endpoint(&session.server_url, "/api/v1/mobile/access")?)
        .headers(auth_headers(&session.token)?)
        .send()
        .await
        .map_err(network_error)?;
    let status = response.status();
    let bytes = read_body(response).await?;
    if status != StatusCode::OK {
        return Err(map_error(status, &bytes));
    }
    serde_json::from_slice(&bytes).map_err(|_| "todo-sync:response".to_string())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileDeviceInstance {
    pub install_id: String,
    pub client_type: String,
    pub device_label: String,
    pub active: bool,
    pub last_sync_at: Option<i64>,
    pub permission_state: String,
    pub revoked_at: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct MobileDevicesEnvelope {
    devices: Vec<MobileDeviceInstance>,
    #[serde(default)]
    plans: Vec<MobilePlan>,
    #[serde(default)]
    receipts: Vec<MobileReceipt>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MobilePlan {
    todo_id: String,
    remind_at: Option<i64>,
    reminder_version: i64,
    completed: bool,
    deleted: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MobileReceipt {
    install_id: String,
    todo_id: String,
    confirmed_version: i64,
    status: String,
    reason: Option<String>,
    confirmed_at: i64,
}

pub async fn fetch_devices(
    client: &Client,
    session: &StoredSession,
) -> Result<MobileDevicesEnvelope, String> {
    let response = client
        .get(endpoint(&session.server_url, "/api/v1/mobile/devices")?)
        .headers(auth_headers(&session.token)?)
        .send()
        .await
        .map_err(network_error)?;
    let status = response.status();
    let bytes = read_body(response).await?;
    if status != StatusCode::OK {
        return Err(map_error(status, &bytes));
    }
    let parsed: MobileDevicesEnvelope =
        serde_json::from_slice(&bytes).map_err(|_| "todo-sync:response".to_string())?;
    Ok(parsed)
}

pub async fn revoke_device(
    client: &Client,
    session: &StoredSession,
    install_id: &str,
) -> Result<(), String> {
    let safe_id = install_id.trim();
    if safe_id.is_empty() || safe_id.contains('/') || safe_id.contains("..") {
        return Err("todo-sync:invalid_request".to_string());
    }
    let path = format!("/api/v1/mobile/devices/{safe_id}");
    let response = client
        .delete(endpoint(&session.server_url, &path)?)
        .headers(auth_headers(&session.token)?)
        .send()
        .await
        .map_err(network_error)?;
    let status = response.status();
    let bytes = read_body(response).await?;
    if status.is_success() {
        Ok(())
    } else {
        Err(map_error(status, &bytes))
    }
}

pub async fn revoke_access(client: &Client, session: &StoredSession) -> Result<(), String> {
    let response = client
        .delete(endpoint(&session.server_url, "/api/v1/mobile/access")?)
        .headers(auth_headers(&session.token)?)
        .send()
        .await
        .map_err(network_error)?;
    let status = response.status();
    let bytes = read_body(response).await?;
    if status.is_success() {
        Ok(())
    } else {
        Err(map_error(status, &bytes))
    }
}
