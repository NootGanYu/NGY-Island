//! Mobile login code issuance, redemption, session validation, and revocation.

use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use axum::Json;
use rusqlite::{params, OptionalExtension, Transaction, TransactionBehavior};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::auth::{hash_token, new_token, now_ms};
use crate::error::ApiError;
use crate::handlers::{authenticate, bearer_token, empty_response, json_response, parse_json};
use crate::mobile::{
    avatar_char_from_email, generate_six_digit_code, hash_login_code, is_valid_v2_doc,
    nickname_from_email, normalize_timezone, DEFAULT_TIMEZONE, DESKTOP_CAPABILITY_FIELD_CONFLICT,
};
use crate::AppState;

const CODE_GEN_WINDOW_MS: i64 = 60_000;
const CODE_GEN_MAX_HITS: usize = 5;
const REDEEM_WINDOW_MS: i64 = 60_000;
const REDEEM_MAX_HITS: usize = 10;

#[derive(Debug, Clone)]
pub struct MobileSession {
    pub session_id: String,
    pub user_id: i64,
    pub email: String,
    pub timezone: String,
    pub auth_generation: i64,
    pub expires_at: i64,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CreateCodeRequest {
    timezone: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExchangeCodeRequest {
    code: String,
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
        return Err(ApiError::status(StatusCode::UNAUTHORIZED, "session_revoked"));
    }
    if expires_at <= now {
        return Err(ApiError::status(StatusCode::UNAUTHORIZED, "session_expired"));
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
                     AND revoked_at IS NULL AND expires_at > ?3",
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

pub async fn create_login_code(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Option<Json<CreateCodeRequest>>, JsonRejection>,
) -> Result<Response, ApiError> {
    if !state.mobile.enabled {
        return Err(ApiError::status(
            StatusCode::SERVICE_UNAVAILABLE,
            "mobile_disabled",
        ));
    }
    let desktop = authenticate(&state, &headers).await?;
    if !state.mobile.is_email_allowed(&desktop.user.email) {
        return Err(ApiError::status(StatusCode::FORBIDDEN, "not_eligible"));
    }
    let req = match payload {
        Ok(Some(Json(req))) => req,
        Ok(None) => CreateCodeRequest::default(),
        Err(err) => parse_json(Err(err))?,
    };
    let now = now_ms();
    let rate_key = format!("gen:{}", desktop.user.id);
    if !state
        .mobile_limiter
        .allow(&rate_key, now, CODE_GEN_WINDOW_MS, CODE_GEN_MAX_HITS)
    {
        return Err(ApiError::status(
            StatusCode::TOO_MANY_REQUESTS,
            "rate_limited",
        ));
    }
    let timezone = normalize_timezone(req.timezone.as_deref());
    let user_id = desktop.user.id;
    let ttl_ms = state.mobile.code_ttl_ms;
    let secret = state.mobile.code_secret.clone();

    let (code, expires_at, saved_tz) = state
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
            tx.execute(
                "INSERT INTO mobile_accounts (user_id, enabled, timezone, min_desktop_capability, auth_generation, updated_at) \
                 VALUES (?1, 0, ?2, ?3, 1, ?4) \
                 ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, updated_at = excluded.updated_at",
                params![user_id, timezone, DESKTOP_CAPABILITY_FIELD_CONFLICT, now],
            )
            .map_err(|_| ApiError::internal())?;
            let auth_generation: i64 = tx
                .query_row(
                    "SELECT auth_generation FROM mobile_accounts WHERE user_id = ?1",
                    params![user_id],
                    |row| row.get(0),
                )
                .map_err(|_| ApiError::internal())?;

            // Invalidate previous unconsumed login codes for this user and purge expired codes.
            tx.execute(
                "DELETE FROM mobile_login_codes WHERE user_id = ?1 OR expires_at <= ?2",
                params![user_id, now],
            )
            .map_err(|_| ApiError::internal())?;

            let mut issued_code = None;
            let expires_at = now.saturating_add(ttl_ms);
            for _ in 0..8 {
                let candidate = generate_six_digit_code();
                let digest = hash_login_code(&secret, &candidate);
                let inserted = tx.execute(
                    "INSERT OR IGNORE INTO mobile_login_codes \
                     (code_hash, user_id, auth_generation, expires_at, consumed_at, created_at) \
                     VALUES (?1, ?2, ?3, ?4, NULL, ?5)",
                    params![digest, user_id, auth_generation, expires_at, now],
                );
                if matches!(inserted, Ok(1)) {
                    issued_code = Some(candidate);
                    break;
                }
            }
            let code = issued_code.ok_or_else(ApiError::internal)?;
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok((code, expires_at, timezone))
        })
        .await?;

    Ok(json_response(
        StatusCode::CREATED,
        json!({
            "code": code,
            "expiresAt": expires_at,
            "ttlSeconds": ttl_ms / 1000,
            "timezone": saved_tz,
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
                "UPDATE mobile_accounts \
                 SET enabled = 0, auth_generation = auth_generation + 1, updated_at = ?2 \
                 WHERE user_id = ?1",
                params![user_id, now],
            )
            .map_err(|_| ApiError::internal())?;
            tx.execute(
                "UPDATE mobile_sessions SET revoked_at = ?2 WHERE user_id = ?1 AND revoked_at IS NULL",
                params![user_id, now],
            )
            .map_err(|_| ApiError::internal())?;
            tx.execute(
                "DELETE FROM mobile_login_codes WHERE user_id = ?1",
                params![user_id],
            )
            .map_err(|_| ApiError::internal())?;
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok(())
        })
        .await?;
    Ok(empty_response(StatusCode::NO_CONTENT))
}

pub async fn exchange_login_code(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<ExchangeCodeRequest>, JsonRejection>,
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
        &format!("redeem:{client_hint}"),
        now,
        REDEEM_WINDOW_MS,
        REDEEM_MAX_HITS,
    ) || !state
        .mobile_limiter
        .allow("redeem:global", now, REDEEM_WINDOW_MS, REDEEM_MAX_HITS * 5)
    {
        return Err(ApiError::status(
            StatusCode::TOO_MANY_REQUESTS,
            "rate_limited",
        ));
    }
    let req = parse_json(payload)?;
    let code = req.code.trim();
    if code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return Err(ApiError::status(StatusCode::UNAUTHORIZED, "invalid_code"));
    }
    let code_hash = hash_login_code(&state.mobile.code_secret, code);
    let token = new_token();
    let token_hash = hash_token(&token);
    let session_id = new_token();
    let session_ttl_ms = state.mobile.session_ttl_ms;
    let allowed_emails = state.mobile.allowed_emails.clone();

    let (user_id, email, timezone, expires_at) = state
        .db
        .run(move |conn| {
            let tx = conn
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(|_| ApiError::internal())?;
            type LoginCodeRow = (i64, i64, i64, Option<i64>, String, String, i64);
            let row: Option<LoginCodeRow> = tx
                .query_row(
                    "SELECT c.user_id, c.auth_generation, c.expires_at, c.consumed_at, \
                            u.email, ma.timezone, ma.auth_generation \
                     FROM mobile_login_codes c \
                     JOIN users u ON u.id = c.user_id \
                     JOIN mobile_accounts ma ON ma.user_id = c.user_id \
                     WHERE c.code_hash = ?1",
                    params![code_hash],
                    |row| {
                        Ok((
                            row.get(0)?,
                            row.get(1)?,
                            row.get(2)?,
                            row.get(3)?,
                            row.get(4)?,
                            row.get(5)?,
                            row.get(6)?,
                        ))
                    },
                )
                .optional()
                .map_err(|_| ApiError::internal())?;
            let Some((user_id, code_gen, code_exp, consumed_at, email, timezone, account_gen)) =
                row
            else {
                return Err(ApiError::status(StatusCode::UNAUTHORIZED, "invalid_code"));
            };
            if consumed_at.is_some() || code_exp <= now || code_gen != account_gen {
                return Err(ApiError::status(StatusCode::UNAUTHORIZED, "invalid_code"));
            }
            if let Some(ref allowed) = allowed_emails {
                if !allowed.iter().any(|e| e == &email) {
                    return Err(ApiError::status(StatusCode::FORBIDDEN, "not_eligible"));
                }
            }
            // Re-verify valid v2 document at redemption time.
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
            let updated = tx
                .execute(
                    "UPDATE mobile_login_codes SET consumed_at = ?2 \
                     WHERE code_hash = ?1 AND consumed_at IS NULL",
                    params![code_hash, now],
                )
                .map_err(|_| ApiError::internal())?;
            if updated != 1 {
                return Err(ApiError::status(StatusCode::UNAUTHORIZED, "invalid_code"));
            }
            tx.execute(
                "UPDATE mobile_accounts SET enabled = 1, updated_at = ?2 WHERE user_id = ?1",
                params![user_id, now],
            )
            .map_err(|_| ApiError::internal())?;
            let expires_at = now.saturating_add(session_ttl_ms);
            tx.execute(
                "INSERT INTO mobile_sessions \
                 (id, token_hash, user_id, auth_generation, created_at, expires_at, revoked_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)",
                params![session_id, token_hash, user_id, account_gen, now, expires_at],
            )
            .map_err(|_| ApiError::internal())?;
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok((user_id, email, timezone, expires_at))
        })
        .await?;

    Ok(json_response(
        StatusCode::CREATED,
        json!({
            "token": token,
            "expiresAt": expires_at,
            "timezone": timezone,
            "scope": ["bookkeeping", "todos", "projects"],
            "account": {
                "id": format!("acct_{user_id}"),
                "email": email,
                "nickname": nickname_from_email(&email),
                "avatarChar": avatar_char_from_email(&email),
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
            conn.execute(
                "UPDATE mobile_sessions SET revoked_at = ?2 WHERE id = ?1",
                params![session.session_id, now],
            )
            .map(|_| ())
            .map_err(|_| ApiError::internal())
        })
        .await?;
    Ok(empty_response(StatusCode::NO_CONTENT))
}
