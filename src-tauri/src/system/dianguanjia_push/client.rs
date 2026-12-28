//! HTTPS snapshot & SSE streaming client for Dianguanjia push.

use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, AUTHORIZATION, CACHE_CONTROL};
use reqwest::{Client, Response, StatusCode};
use serde::Deserialize;
use serde_json::Value;

use crate::system::todo_cloud_sync::StoredSession;
use crate::system::updater::{apply_proxy, CachedProxyClient};

use super::types::{DianguanjiaEvent, DianguanjiaPanel};

const MAX_SNAPSHOT_BYTES: usize = 2 * 1024 * 1024;

static SNAPSHOT_CLIENT: CachedProxyClient = CachedProxyClient::new();
static STREAM_CLIENT: CachedProxyClient = CachedProxyClient::new();

#[derive(Debug, PartialEq, Eq)]
pub enum ClientError {
    Unauthorized,
    Forbidden,
    DisabledOnServer,
    Network(String),
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerSnapshot {
    pub cursor: u64,
    pub panel: Option<DianguanjiaPanel>,
    #[serde(default)]
    pub events: Vec<DianguanjiaEvent>,
}

fn snapshot_client() -> Result<Client, ClientError> {
    SNAPSHOT_CLIENT
        .get(|proxy| {
            let builder = Client::builder()
                .connect_timeout(Duration::from_secs(5))
                .timeout(Duration::from_secs(20))
                .redirect(reqwest::redirect::Policy::none());
            apply_proxy(builder, proxy)
                .and_then(reqwest::ClientBuilder::build)
                .map_err(|_| "dianguanjia:network".to_string())
        })
        .map_err(ClientError::Network)
}

fn stream_client() -> Result<Client, ClientError> {
    STREAM_CLIENT
        .get(|proxy| {
            let builder = Client::builder()
                .connect_timeout(Duration::from_secs(10))
                .redirect(reqwest::redirect::Policy::none());
            apply_proxy(builder, proxy)
                .and_then(reqwest::ClientBuilder::build)
                .map_err(|_| "dianguanjia:network".to_string())
        })
        .map_err(ClientError::Network)
}

fn endpoint(base_url: &str, path: &str) -> Result<reqwest::Url, ClientError> {
    let raw = format!("{}{}", base_url.trim_end_matches('/'), path);
    reqwest::Url::parse(&raw).map_err(|_| ClientError::Network("dianguanjia:invalid_url".to_string()))
}

fn auth_headers(token: &str, accept: &'static str) -> Result<HeaderMap, ClientError> {
    let mut auth = HeaderValue::from_str(&format!("Bearer {token}"))
        .map_err(|_| ClientError::Network("dianguanjia:storage".to_string()))?;
    auth.set_sensitive(true);
    let mut headers = HeaderMap::new();
    headers.insert(ACCEPT, HeaderValue::from_static(accept));
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    headers.insert(AUTHORIZATION, auth);
    Ok(headers)
}

fn parse_error_code(body: &[u8]) -> Option<String> {
    let value: Value = serde_json::from_slice(body).ok()?;
    value.get("error")?.as_str().map(str::to_string)
}

fn map_status_error(status: StatusCode, body: &[u8]) -> ClientError {
    if status == StatusCode::UNAUTHORIZED {
        return ClientError::Unauthorized;
    }
    if status == StatusCode::FORBIDDEN {
        return ClientError::Forbidden;
    }
    if status == StatusCode::NOT_FOUND && parse_error_code(body).as_deref() == Some("disabled") {
        return ClientError::DisabledOnServer;
    }
    ClientError::Network(format!("dianguanjia:http:{}", status.as_u16()))
}

async fn read_bounded(mut response: Response, max_bytes: usize) -> Result<Vec<u8>, ClientError> {
    let mut body = Vec::new();
    loop {
        let chunk = response
            .chunk()
            .await
            .map_err(|err| {
                if err.is_timeout() {
                    ClientError::Network("dianguanjia:timeout".to_string())
                } else {
                    ClientError::Network("dianguanjia:network".to_string())
                }
            })?;
        let Some(chunk) = chunk else {
            break;
        };
        if body.len().saturating_add(chunk.len()) > max_bytes {
            return Err(ClientError::Network("dianguanjia:response".to_string()));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

pub async fn fetch_snapshot(session: &StoredSession) -> Result<ServerSnapshot, ClientError> {
    let client = snapshot_client()?;
    let response = client
        .get(endpoint(&session.server_url, "/api/v1/dianguanjia/snapshot")?)
        .headers(auth_headers(&session.token, "application/json")?)
        .send()
        .await
        .map_err(|err| {
            if err.is_timeout() {
                ClientError::Network("dianguanjia:timeout".to_string())
            } else {
                ClientError::Network("dianguanjia:network".to_string())
            }
        })?;
    let status = response.status();
    let bytes = read_bounded(response, MAX_SNAPSHOT_BYTES).await?;
    if status != StatusCode::OK {
        return Err(map_status_error(status, &bytes));
    }
    serde_json::from_slice(&bytes)
        .map_err(|_| ClientError::Network("dianguanjia:response".to_string()))
}

pub async fn open_stream(
    session: &StoredSession,
    since: Option<u64>,
) -> Result<Response, ClientError> {
    let client = stream_client()?;
    let path = match since {
        Some(cursor) => format!("/api/v1/dianguanjia/stream?since={cursor}"),
        None => "/api/v1/dianguanjia/stream".to_string(),
    };
    let response = client
        .get(endpoint(&session.server_url, &path)?)
        .headers(auth_headers(&session.token, "text/event-stream")?)
        .send()
        .await
        .map_err(|err| {
            if err.is_timeout() {
                ClientError::Network("dianguanjia:timeout".to_string())
            } else {
                ClientError::Network("dianguanjia:network".to_string())
            }
        })?;
    let status = response.status();
    if status != StatusCode::OK {
        let bytes = read_bounded(response, 64 * 1024).await.unwrap_or_default();
        return Err(map_status_error(status, &bytes));
    }
    Ok(response)
}
