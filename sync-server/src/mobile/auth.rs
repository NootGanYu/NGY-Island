//! Mobile account login, session validation, and revocation.

use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use axum::Json;
use rusqlite::{params, OptionalExtension, Transaction, TransactionBehavior};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::auth::{hash_token, new_token, normalize_email, now_ms, valid_password};
use crate::error::ApiError;
use crate::handlers::{
    authenticate, bearer_token, empty_response, json_response, parse_json, verify_password,
};
use crate::mobile::{
    avatar_char_from_email, is_valid_v2_doc, nickname_from_email, normalize_timezone,
    DEFAULT_TIMEZONE, DESKTOP_CAPABILITY_FIELD_CONFLICT,
};
use crate::AppState;

const LOGIN_WINDOW_MS: i64 = 60_000;
const LOGIN_MAX_HITS: usize = 10;

#[derive(Debug, Clone)]
pub struct MobileSession {
    pub session_id: String,
    pub user_id: i64,
    pub email: String,
    pub timezone: String,
    pub auth_generation: i64,
    pub expires_at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileLoginRequest {
    email: String,
    password: String,
    timezone: Option<String>,
    client_type: Option<String>,
    install_id: Option<String>,
    device_label: Option<String>,
}

pub fn authenticate_mobile_in_tx(
    tx: &Transaction<'_>,
    token_hash: &str,
    now: i64,
) -> Result<MobileSession, ApiError> {
    let row = tx
        .query_row(
            "SELECT ms.id, ms.user_id, u.email, ma.timezone, ma.auth_generation, ms.expires_at, \
                    ms.auth_generation, ms.revoked_at, ma.enabled \
             FROM mobile_sessions ms \
             JOIN users u ON u.id = ms.user_id \
             JOIN mobile_accounts ma ON ma.user_id = ms.user_id \
             WHERE ms.token_hash = ?1",
            params![token_hash],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, i64>(4)?,
                    row.get::<_, i64>(5)?,
                    row.get::<_, i64>(6)?,
                    row.get::<_, Option<i64>>(7)?,
                    row.get::<_, i64>(8)?,
                ))
            },
        )
        .optional()
        .map_err(|_| ApiError::internal())?;
    let Some((
        session_id,
        user_id,
        email,
        timezone,
        account_gen,
        expires_at,
        session_gen,
        revoked_at,
        enabled,
    )) = row
    else {
        return Err(ApiError::unauthorized());
    };
    if revoked_at.is_some() || session_gen != account_gen || enabled == 0 {
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "session_revoked",
        ));
    }
    if expires_at <= now {
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "session_expired",
        ));
    }
    Ok(MobileSession {
        session_id,
        user_id,
        email,
        timezone,
        auth_generation: account_gen,
        expires_at,
    })
}

pub async fn authenticate_mobile(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<MobileSession, ApiError> {
    if !state.mobile.enabled {
        return Err(ApiError::status(
            StatusCode::SERVICE_UNAVAILABLE,
            "mobile_disabled",
        ));
    }
    let token = bearer_token(headers)?;
    let token_hash = hash_token(&token);
    let now = now_ms();
    let session = state
        .db
        .run(move |conn| {
            let tx = conn.transaction().map_err(|_| ApiError::internal())?;
            let session = authenticate_mobile_in_tx(&tx, &token_hash, now)?;
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok(session)
        })
        .await?;
    if !state.mobile.is_email_allowed(&session.email) {
        return Err(ApiError::status(StatusCode::FORBIDDEN, "not_eligible"));
    }
    Ok(session)
}

pub async fn get_mobile_access(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let desktop = authenticate(&state, &headers).await?;
    let user_id = desktop.user.id;
    let email = desktop.user.email.clone();
    let server_enabled = state.mobile.enabled;
    let email_allowed = state.mobile.is_email_allowed(&email);
    let now = now_ms();

    let (has_v2, account_enabled, timezone, active_sessions) = state
        .db
        .run(move |conn| {
            let doc_raw: Option<String> = conn
                .query_row(
                    "SELECT data FROM sync_docs WHERE user_id = ?1",
                    params![user_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|_| ApiError::internal())?;
            let has_v2 = doc_raw
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
                .is_some_and(|v| is_valid_v2_doc(&v));

            let account: Option<(i64, String, i64)> = conn
                .query_row(
                    "SELECT enabled, timezone, auth_generation FROM mobile_accounts WHERE user_id = ?1",
                    params![user_id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                )
                .optional()
                .map_err(|_| ApiError::internal())?;

            let (account_enabled, timezone, gen_num) = match account {
                Some((en, tz, g)) => (en != 0, tz, g),
                None => (false, DEFAULT_TIMEZONE.to_string(), 1),
            };
            let active_sessions: i64 = conn
                .query_row(
                    "SELECT COUNT(1) FROM mobile_sessions \
                     WHERE user_id = ?1 AND auth_generation = ?2 \
                     AND revoked_at IS NULL AND expires_at > ?3 \
                     AND NOT EXISTS (SELECT 1 FROM mobile_device_instances d WHERE d.session_id=mobile_sessions.id AND d.client_type='android-app')",
                    params![user_id, gen_num, now],
                    |row| row.get(0),
                )
                .map_err(|_| ApiError::internal())?;
            Ok((has_v2, account_enabled, timezone, active_sessions))
        })
        .await?;

    let block_reason: Option<&'static str> = if !server_enabled {
        Some("mobile_disabled")
    } else if !email_allowed {
        Some("not_eligible")
    } else if !has_v2 {
        Some("v2_sync_required")
    } else {
        None
    };

    Ok(json_response(
        StatusCode::OK,
        json!({
            "supported": true,
            "serverEnabled": server_enabled,
            "eligible": block_reason.is_none(),
            "enabled": account_enabled,
            "hasActiveSession": active_sessions > 0,
            "activeSessions": active_sessions,
            "timezone": timezone,
            "blockReason": block_reason,
            "scope": ["bookkeeping", "todos", "projects"],
        }),
    ))
}

pub async fn revoke_mobile_access(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let desktop = authenticate(&state, &headers).await?;
    let user_id = desktop.user.id;
    let now = now_ms();
    state
        .db
        .run(move |conn| {
            let tx = conn
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(|_| ApiError::internal())?;
            tx.execute(
                "UPDATE mobile_sessions SET revoked_at = ?2 \
                 WHERE user_id = ?1 AND revoked_at IS NULL \
                 AND id NOT IN (\
                    SELECT session_id FROM mobile_device_instances \
                    WHERE user_id = ?1 AND client_type = 'android-app' AND revoked_at IS NULL AND session_id IS NOT NULL\
                 )",
                params![user_id, now],
            )
            .map_err(|_| ApiError::internal())?;
            tx.execute(
                "UPDATE mobile_device_instances SET revoked_at = ?2, updated_at = ?2 \
                 WHERE user_id = ?1 AND client_type = 'wechat-mini' AND revoked_at IS NULL",
                params![user_id, now],
            )
            .map_err(|_| ApiError::internal())?;
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok(())
        })
        .await?;
    Ok(empty_response(StatusCode::NO_CONTENT))
}

pub async fn login_mobile(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<MobileLoginRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    if !state.mobile.enabled {
        return Err(ApiError::status(
            StatusCode::SERVICE_UNAVAILABLE,
            "mobile_disabled",
        ));
    }
    let now = now_ms();
    let client_hint = headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("direct");
    if !state.mobile_limiter.allow(
        &format!("login:{client_hint}"),
        now,
        LOGIN_WINDOW_MS,
        LOGIN_MAX_HITS,
    ) || !state
        .mobile_limiter
        .allow("login:global", now, LOGIN_WINDOW_MS, LOGIN_MAX_HITS * 5)
    {
        return Err(ApiError::status(
            StatusCode::TOO_MANY_REQUESTS,
            "rate_limited",
        ));
    }
    let req = parse_json(payload)?;
    let Some(email) = normalize_email(&req.email) else {
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
        ));
    };
    if !valid_password(&req.password) {
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
        ));
    }
    let lookup_email = email.clone();
    let row = state
        .db
        .run(move |conn| {
            conn.query_row(
                "SELECT id, email, password_hash FROM users WHERE email = ?1",
                params![lookup_email],
                |row| {
                    Ok((
                        row.get::<_, i64>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                    ))
                },
            )
            .optional()
            .map_err(|_| ApiError::internal())
        })
        .await?;
    let Some((user_id, stored_email, stored_hash)) = row else {
        let dummy = state.dummy_hash.clone();
        let _ = verify_password(&state, req.password, dummy).await?;
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
        ));
    };
    if !verify_password(&state, req.password, stored_hash).await? {
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
        ));
    }
    if !state.mobile.is_email_allowed(&stored_email) {
        return Err(ApiError::status(StatusCode::FORBIDDEN, "not_eligible"));
    }
    let requested_timezone = normalize_timezone(req.timezone.as_deref());
    let client_type = match req.client_type.as_deref().map(str::trim) {
        Some(crate::mobile::reminders::CLIENT_TYPE_ANDROID_APP) => {
            crate::mobile::reminders::CLIENT_TYPE_ANDROID_APP.to_string()
        }
        _ => crate::mobile::reminders::CLIENT_TYPE_WECHAT_MINI.to_string(),
    };
    let token = new_token();
    let token_hash = hash_token(&token);
    let session_id = new_token();
    let install_id = if client_type == crate::mobile::reminders::CLIENT_TYPE_ANDROID_APP {
        req.install_id
            .as_deref()
            .map(str::trim)
            .filter(|s| {
                !s.is_empty()
                    && s.len() <= 128
                    && s.bytes()
                        .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
            })
            .ok_or_else(ApiError::bad_request)?
            .to_string()
    } else {
        format!("{client_type}::{session_id}")
    };
    let device_label = req
        .device_label
        .as_deref()
        .map(str::trim)
        .unwrap_or_default()
        .chars()
        .take(64)
        .collect::<String>();
    let session_ttl_ms = state.mobile.session_ttl_ms;
    let install_id_for_resp = install_id.clone();
    let client_type_for_resp = client_type.clone();

    let (timezone, expires_at) = state
        .db
        .run(move |conn| {
            let tx = conn
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(|_| ApiError::internal())?;
            let doc_raw: Option<String> = tx
                .query_row(
                    "SELECT data FROM sync_docs WHERE user_id = ?1",
                    params![user_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|_| ApiError::internal())?;
            let has_v2 = doc_raw
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
                .is_some_and(|v| is_valid_v2_doc(&v));
            if !has_v2 {
                return Err(ApiError::status(
                    StatusCode::PRECONDITION_FAILED,
                    "v2_sync_required",
                ));
            }
            // 已有账号沿用确认过的业务时区，登录不自动覆盖 timezone
            tx.execute(
                "INSERT INTO mobile_accounts (user_id, enabled, timezone, min_desktop_capability, auth_generation, updated_at) \
                 VALUES (?1, 1, ?2, ?3, 1, ?4) \
                 ON CONFLICT(user_id) DO UPDATE SET enabled = 1, updated_at = excluded.updated_at",
                params![user_id, requested_timezone, DESKTOP_CAPABILITY_FIELD_CONFLICT, now],
            )
            .map_err(|_| ApiError::internal())?;
            let (persisted_timezone, auth_generation): (String, i64) = tx
                .query_row(
                    "SELECT timezone, auth_generation FROM mobile_accounts WHERE user_id = ?1",
                    params![user_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .map_err(|_| ApiError::internal())?;
            let prior: Option<(i64, String, Option<String>)> = tx.query_row(
                "SELECT user_id, client_type, session_id FROM mobile_device_instances WHERE install_id=?1",
                params![install_id], |row| Ok((row.get(0)?,row.get(1)?,row.get(2)?))
            ).optional().map_err(|_|ApiError::internal())?;
            if let Some((owner, kind, old_session)) = prior {
                if owner != user_id || kind != client_type {
                    return Err(ApiError::status(StatusCode::CONFLICT,"install_id_in_use"));
                }
                tx.execute("UPDATE mobile_sessions SET revoked_at=?1 WHERE id=?2 AND revoked_at IS NULL",
                    params![now,old_session]).map_err(|_|ApiError::internal())?;
                tx.execute("DELETE FROM reminder_device_receipts WHERE user_id=?1 AND install_id=?2",
                    params![user_id,install_id]).map_err(|_|ApiError::internal())?;
            }
            let expires_at = now.saturating_add(session_ttl_ms);
            tx.execute(
                "INSERT INTO mobile_sessions \
                 (id, token_hash, user_id, auth_generation, created_at, expires_at, revoked_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)",
                params![session_id, token_hash, user_id, auth_generation, now, expires_at],
            )
            .map_err(|_| ApiError::internal())?;
            tx.execute(
                "INSERT INTO mobile_device_instances \
                 (install_id, user_id, client_type, device_label, session_id, last_sync_at, permission_state, revoked_at, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'unknown', NULL, ?6, ?6) \
                 ON CONFLICT(install_id) DO UPDATE SET \
                 permission_state = 'unknown', \
                 device_label = excluded.device_label, \
                 session_id = excluded.session_id, \
                 last_sync_at = excluded.last_sync_at, \
                 revoked_at = NULL, \
                 updated_at = excluded.updated_at",
                params![install_id, user_id, client_type, device_label, session_id, now],
            )
            .map_err(|_| ApiError::internal())?;
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok((persisted_timezone, expires_at))
        })
        .await?;

    Ok(json_response(
        StatusCode::CREATED,
        json!({
            "token": token,
            "expiresAt": expires_at,
            "timezone": timezone,
            "clientType": client_type_for_resp,
            "installId": install_id_for_resp,
            "scope": ["bookkeeping", "todos", "projects"],
            "account": {
                "id": format!("acct_{user_id}"),
                "email": stored_email,
                "nickname": nickname_from_email(&stored_email),
                "avatarChar": avatar_char_from_email(&stored_email),
            },
        }),
    ))
}

pub async fn get_mobile_session(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "expiresAt": session.expires_at,
            "timezone": session.timezone,
            "scope": ["bookkeeping", "todos", "projects"],
            "account": {
                "id": format!("acct_{}", session.user_id),
                "email": session.email,
                "nickname": nickname_from_email(&session.email),
                "avatarChar": avatar_char_from_email(&session.email),
            },
        }),
    ))
}

pub async fn logout_mobile_session(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    let now = now_ms();
    state
        .db
        .run(move |conn| {
            let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|_|ApiError::internal())?;
            tx.execute("UPDATE mobile_device_instances SET revoked_at=?2, updated_at=?2 WHERE session_id=?1",
                params![session.session_id,now]).map_err(|_|ApiError::internal())?;
            tx.execute(
                "UPDATE mobile_sessions SET revoked_at = ?2 WHERE id = ?1",
                params![session.session_id, now],
            )
            .map_err(|_| ApiError::internal())?;
            tx.commit().map_err(|_|ApiError::internal())
        })
        .await?;
    Ok(empty_response(StatusCode::NO_CONTENT))
}
