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
