//! HTTPS transport for the self-hosted sync service. Errors are stable codes, never bodies.

use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, AUTHORIZATION, CONTENT_TYPE};
use reqwest::{Client, Response, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::system::updater::{apply_proxy, CachedProxyClient};

use super::session::StoredSession;

const MAX_RESPONSE_BYTES: usize = 4 * 1024 * 1024 + 256 * 1024;

static CLIENT: CachedProxyClient = CachedProxyClient::new();

pub fn http_client() -> Result<Client, String> {
    CLIENT.get(|proxy| {
        let builder = Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(20))
            .redirect(reqwest::redirect::Policy::none());
        apply_proxy(builder, proxy)
            .and_then(reqwest::ClientBuilder::build)
            .map_err(|_| "todo-sync:network".to_string())
    })
}

pub fn normalize_server_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return Err("todo-sync:invalid_url".to_string());
    }
    let mut url = reqwest::Url::parse(trimmed).map_err(|_| "todo-sync:invalid_url".to_string())?;
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("todo-sync:invalid_url".to_string());
    }
    let host = url
        .host_str()
        .ok_or_else(|| "todo-sync:invalid_url".to_string())?
        .to_string();
    let allowed = url.scheme() == "https"
        || (url.scheme() == "http" && matches!(host.as_str(), "localhost" | "127.0.0.1"));
    if !allowed {
        return Err("todo-sync:invalid_url".to_string());
    }
    let path = url.path().trim_end_matches('/').to_string();
    url.set_path(if path.is_empty() { "/" } else { &path });
    url.set_query(None);
    url.set_fragment(None);
    let mut normalized = url.to_string();
    while normalized.ends_with('/') {
        normalized.pop();
    }
    Ok(normalized)
}

pub(super) fn endpoint(base_url: &str, path: &str) -> Result<reqwest::Url, String> {
    let raw = format!("{}{}", base_url.trim_end_matches('/'), path);
    reqwest::Url::parse(&raw).map_err(|_| "todo-sync:invalid_url".to_string())
}

pub(super) fn network_error(error: reqwest::Error) -> String {
    if error.is_timeout() {
        "todo-sync:timeout".to_string()
    } else {
        "todo-sync:network".to_string()
    }
}

pub(super) async fn read_body(mut response: Response) -> Result<Vec<u8>, String> {
    let mut body = Vec::new();
    loop {
        let chunk = response.chunk().await.map_err(network_error)?;
        let Some(chunk) = chunk else {
            break;
        };
        if body.len().saturating_add(chunk.len()) > MAX_RESPONSE_BYTES {
            return Err("todo-sync:response".to_string());
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

fn error_code(body: &[u8]) -> Option<String> {
    let value: Value = serde_json::from_slice(body).ok()?;
    value.get("error")?.as_str().map(str::to_string)
}

pub(super) fn map_error(status: StatusCode, body: &[u8]) -> String {
    if let Some(code) = error_code(body) {
        if matches!(
            code.as_str(),
            "invalid_credentials"
                | "invalid_invite"
                | "registration_closed"
                | "email_taken"
                | "payload_too_large"
                | "invalid_request"
                | "unauthorized"
                | "upgrade_required"
                | "mobile_disabled"
                | "v2_sync_required"
                | "rate_limited"
        ) {
            return format!("todo-sync:{code}");
        }
    }
    if status == StatusCode::UNAUTHORIZED {
        return "todo-sync:unauthorized".to_string();
    }
    if status == StatusCode::PAYLOAD_TOO_LARGE {
        return "todo-sync:payload_too_large".to_string();
    }
    if status == StatusCode::UPGRADE_REQUIRED {
        return "todo-sync:upgrade_required".to_string();
    }
    format!("todo-sync:http:{}", status.as_u16())
}

pub(super) fn auth_headers(token: &str) -> Result<HeaderMap, String> {
    let mut value = HeaderValue::from_str(&format!("Bearer {token}"))
        .map_err(|_| "todo-sync:storage".to_string())?;
    value.set_sensitive(true);
    let mut headers = HeaderMap::new();
    headers.insert(ACCEPT, HeaderValue::from_static("application/json"));
    headers.insert(AUTHORIZATION, value);
    Ok(headers)
}

pub struct AuthSession {
    pub token: String,
    pub user_id: i64,
    pub email: String,
}

#[derive(Deserialize)]
struct AuthUser {
    id: i64,
    email: String,
}

#[derive(Deserialize)]
struct AuthResponse {
    token: String,
    user: AuthUser,
}

async fn auth_request(
    client: &Client,
    server_url: &str,
    path: &str,
    body: Value,
    expected: StatusCode,
) -> Result<AuthSession, String> {
    let response = client
        .post(endpoint(server_url, path)?)
        .header(ACCEPT, "application/json")
        .header(CONTENT_TYPE, "application/json")
        .json(&body)
        .send()
        .await
        .map_err(network_error)?;
    let status = response.status();
    let bytes = read_body(response).await?;
    if status != expected && status != StatusCode::OK && status != StatusCode::CREATED {
        return Err(map_error(status, &bytes));
    }
    let parsed: AuthResponse =
        serde_json::from_slice(&bytes).map_err(|_| "todo-sync:response".to_string())?;
    Ok(AuthSession {
        token: parsed.token,
        user_id: parsed.user.id,
        email: parsed.user.email,
    })
}

pub async fn register(
    client: &Client,
    server_url: &str,
    email: &str,
    password: &str,
    invite_code: &str,
) -> Result<AuthSession, String> {
    auth_request(
        client,
        server_url,
        "/api/v1/auth/register",
        json!({ "email": email, "password": password, "inviteCode": invite_code }),
        StatusCode::CREATED,
    )
    .await
}

pub async fn login(
    client: &Client,
    server_url: &str,
    email: &str,
    password: &str,
) -> Result<AuthSession, String> {
    auth_request(
        client,
        server_url,
        "/api/v1/auth/login",
        json!({ "email": email, "password": password }),
        StatusCode::OK,
    )
    .await
}

pub async fn logout(client: &Client, session: &StoredSession) -> Result<(), String> {
    let response = client
        .post(endpoint(&session.server_url, "/api/v1/auth/logout")?)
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

pub struct FetchResponse {
    pub changed: bool,
    pub revision: u64,
    pub updated_at: Option<i64>,
    pub data: Option<Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncResponse {
    revision: u64,
    updated_at: Option<i64>,
    data: Value,
}

pub async fn fetch(
    client: &Client,
    session: &StoredSession,
    since_revision: u64,
) -> Result<FetchResponse, String> {
    let path = format!("/api/v1/sync?since={since_revision}");
    let response = client
        .get(endpoint(&session.server_url, &path)?)
        .headers(auth_headers(&session.token)?)
        .send()
        .await
        .map_err(network_error)?;
    let status = response.status();
    let bytes = read_body(response).await?;
    if status == StatusCode::NOT_MODIFIED {
        return Ok(FetchResponse {
            changed: false,
            revision: since_revision,
            updated_at: None,
            data: None,
        });
    }
    if status == StatusCode::OK {
        let parsed: SyncResponse =
            serde_json::from_slice(&bytes).map_err(|_| "todo-sync:response".to_string())?;
        if parsed.data.is_null() {
            return Ok(FetchResponse {
                changed: false,
                revision: parsed.revision,
                updated_at: parsed.updated_at,
                data: None,
            });
        }
        return Ok(FetchResponse {
            changed: true,
            revision: parsed.revision,
            updated_at: parsed.updated_at,
            data: Some(parsed.data),
        });
    }
    Err(map_error(status, &bytes))
}

pub enum PushResponse {
    Saved {
        revision: u64,
        updated_at: i64,
    },
    Conflict {
        revision: u64,
        updated_at: Option<i64>,
        data: Value,
    },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PushRequest<'a> {
    base_revision: u64,
    data: &'a Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavedResponse {
    revision: u64,
    updated_at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConflictResponse {
    revision: u64,
    updated_at: Option<i64>,
    data: Value,
}

pub async fn push(
    client: &Client,
    session: &StoredSession,
    base_revision: u64,
    data: Value,
) -> Result<PushResponse, String> {
    let response = client
        .put(endpoint(&session.server_url, "/api/v1/sync")?)
        .headers(auth_headers(&session.token)?)
        .header("X-Sync-Capabilities", "field-conflict-v1,shared-reminders-v1")
        .header(CONTENT_TYPE, "application/json")
        .json(&PushRequest {
            base_revision,
            data: &data,
        })
        .send()
        .await
        .map_err(network_error)?;
    let status = response.status();
    let bytes = read_body(response).await?;
    if status == StatusCode::OK {
        let parsed: SavedResponse =
            serde_json::from_slice(&bytes).map_err(|_| "todo-sync:response".to_string())?;
        return Ok(PushResponse::Saved {
            revision: parsed.revision,
            updated_at: parsed.updated_at,
        });
    }
    if status == StatusCode::CONFLICT {
        let parsed: ConflictResponse =
            serde_json::from_slice(&bytes).map_err(|_| "todo-sync:response".to_string())?;
        return Ok(PushResponse::Conflict {
            revision: parsed.revision,
            updated_at: parsed.updated_at,
            data: parsed.data,
        });
    }
    Err(map_error(status, &bytes))
}
