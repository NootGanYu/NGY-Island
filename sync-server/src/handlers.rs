//! HTTP handlers: health, authentication and sync document exchange.

use std::sync::Arc;

use axum::extract::rejection::{JsonRejection, QueryRejection};
use axum::extract::{Query, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::auth::{
    constant_time_eq, hash_token, new_token, normalize_email, now_ms, valid_password,
};
use crate::error::ApiError;
use crate::{AppState, MAX_DATA_BYTES};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterRequest {
    email: String,
    password: String,
    #[serde(default)]
    invite_code: String,
}

#[derive(Deserialize)]
pub struct LoginRequest {
    email: String,
    password: String,
}

#[derive(Deserialize)]
pub struct GetSyncQuery {
    since: Option<u64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PutSyncRequest {
    base_revision: u64,
    data: Value,
}

#[derive(Serialize)]
pub(crate) struct AuthUser {
    pub(crate) id: i64,
    pub(crate) email: String,
}

pub(crate) struct AuthSession {
    pub(crate) user: AuthUser,
    pub(crate) token_hash: String,
}

pub(crate) fn json_response<T: Serialize>(status: StatusCode, body: T) -> Response {
    let mut response = (status, Json(body)).into_response();
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store"),
    );
    response
}

pub(crate) fn empty_response(status: StatusCode) -> Response {
    let mut response = status.into_response();
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store"),
    );
    response
}

pub(crate) fn parse_json<T: DeserializeOwned>(
    payload: Result<Json<T>, JsonRejection>,
) -> Result<T, ApiError> {
    match payload {
        Ok(Json(value)) => Ok(value),
        Err(rejection) => {
            if rejection.status() == StatusCode::PAYLOAD_TOO_LARGE {
                Err(ApiError::status(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    "payload_too_large",
                ))
            } else {
                Err(ApiError::bad_request())
            }
        }
    }
}

pub(crate) fn bearer_token(headers: &HeaderMap) -> Result<String, ApiError> {
    let value = headers
        .get(header::AUTHORIZATION)
        .and_then(|header| header.to_str().ok())
        .ok_or_else(ApiError::unauthorized)?;
    let token = value
        .strip_prefix("Bearer ")
        .map(str::trim)
        .filter(|token| !token.is_empty() && token.len() <= 256)
        .ok_or_else(ApiError::unauthorized)?;
    Ok(token.to_string())
}

pub(crate) async fn authenticate(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<AuthSession, ApiError> {
    let token = bearer_token(headers)?;
    let token_hash = hash_token(&token);
    let lookup_hash = token_hash.clone();
    let now = now_ms();
    let user = state
        .db
        .run(move |conn| {
            conn.execute(
                "DELETE FROM sessions WHERE expires_at <= ?1",
                params![now],
            )
            .map_err(|_| ApiError::internal())?;
            conn.query_row(
                "SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id \
                 WHERE s.token_hash = ?1 AND s.expires_at > ?2",
                params![lookup_hash, now],
                |row| {
                    Ok(AuthUser {
                        id: row.get(0)?,
                        email: row.get(1)?,
                    })
                },
            )
            .optional()
            .map_err(|_| ApiError::internal())
        })
        .await?
        .ok_or_else(ApiError::unauthorized)?;
    Ok(AuthSession { user, token_hash })
}

async fn hash_password(state: &AppState, password: String) -> Result<String, ApiError> {
    let permit = state
        .hash_slots
        .clone()
        .acquire_owned()
        .await
        .map_err(|_| ApiError::internal())?;
    let passwords = Arc::clone(&state.passwords);
    let hashed = tokio::task::spawn_blocking(move || passwords.hash(&password))
        .await
        .map_err(|_| ApiError::internal())??;
    drop(permit);
    Ok(hashed)
}

pub(crate) async fn verify_password(
    state: &AppState,
    password: String,
    encoded: String,
) -> Result<bool, ApiError> {
    let permit = state
        .hash_slots
        .clone()
        .acquire_owned()
        .await
        .map_err(|_| ApiError::internal())?;
    let passwords = Arc::clone(&state.passwords);
    let valid = tokio::task::spawn_blocking(move || passwords.verify(&password, &encoded))
        .await
        .map_err(|_| ApiError::internal())?;
    drop(permit);
    Ok(valid)
}

fn is_unique_violation(error: &rusqlite::Error) -> bool {
    matches!(
        error,
        rusqlite::Error::SqliteFailure(failure, _)
            if failure.code == rusqlite::ErrorCode::ConstraintViolation
    )
}

pub async fn no_store(request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .entry(header::CACHE_CONTROL)
        .or_insert(HeaderValue::from_static("no-store"));
    response
}

pub async fn not_found() -> ApiError {
    ApiError::status(StatusCode::NOT_FOUND, "not_found")
}

pub async fn health() -> Response {
    json_response(StatusCode::OK, json!({ "status": "ok" }))
}

pub async fn register(
    State(state): State<Arc<AppState>>,
    payload: Result<Json<RegisterRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    let request = parse_json(payload)?;
    let expected = state
        .registration_code
        .as_deref()
        .ok_or_else(|| ApiError::status(StatusCode::FORBIDDEN, "registration_closed"))?;
    if !constant_time_eq(expected.as_bytes(), request.invite_code.as_bytes()) {
        return Err(ApiError::status(StatusCode::FORBIDDEN, "invalid_invite"));
    }
    let email = normalize_email(&request.email).ok_or_else(ApiError::bad_request)?;
    if !valid_password(&request.password) {
        return Err(ApiError::bad_request());
    }
    let lookup_email = email.clone();
    let exists = state
        .db
        .run(move |conn| {
            conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM users WHERE email = ?1)",
                params![lookup_email],
                |row| row.get::<_, i64>(0),
            )
            .map_err(|_| ApiError::internal())
        })
        .await?;
    if exists != 0 {
        return Err(ApiError::status(StatusCode::CONFLICT, "email_taken"));
    }
    let password_hash = hash_password(&state, request.password).await?;
    let token = new_token();
    let token_hash = hash_token(&token);
    let now = now_ms();
    let expires_at = now.saturating_add(state.session_ttl_ms);
    let insert_email = email.clone();
    let user_id = state
        .db
        .run(move |conn| {
            let transaction = conn.transaction().map_err(|_| ApiError::internal())?;
            transaction
                .execute(
                    "INSERT INTO users (email, password_hash, created_at) VALUES (?1, ?2, ?3)",
                    params![insert_email, password_hash, now],
                )
                .map_err(|error| {
                    if is_unique_violation(&error) {
                        ApiError::status(StatusCode::CONFLICT, "email_taken")
                    } else {
                        ApiError::internal()
                    }
                })?;
            let user_id = transaction.last_insert_rowid();
            transaction
                .execute(
                    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) \
                     VALUES (?1, ?2, ?3, ?4)",
                    params![token_hash, user_id, now, expires_at],
                )
                .map_err(|_| ApiError::internal())?;
            transaction.commit().map_err(|_| ApiError::internal())?;
            Ok(user_id)
        })
        .await?;
    Ok(json_response(
        StatusCode::CREATED,
        json!({ "token": token, "user": { "id": user_id, "email": email } }),
    ))
}

pub async fn login(
    State(state): State<Arc<AppState>>,
    payload: Result<Json<LoginRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    let request = parse_json(payload)?;
    if !valid_password(&request.password) {
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
        ));
    }
    let Some(email) = normalize_email(&request.email) else {
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
        ));
    };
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
        let _ = verify_password(&state, request.password, dummy).await?;
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
        ));
    };
    if !verify_password(&state, request.password, stored_hash).await? {
        return Err(ApiError::status(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
        ));
    }
    let token = new_token();
    let token_hash = hash_token(&token);
    let now = now_ms();
    let expires_at = now.saturating_add(state.session_ttl_ms);
    state
        .db
        .run(move |conn| {
            conn.execute(
                "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) \
                 VALUES (?1, ?2, ?3, ?4)",
                params![token_hash, user_id, now, expires_at],
            )
            .map(|_| ())
            .map_err(|_| ApiError::internal())
        })
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "token": token, "user": { "id": user_id, "email": stored_email } }),
    ))
}

pub async fn logout(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let session = authenticate(&state, &headers).await?;
    state
        .db
        .run(move |conn| {
            conn.execute(
                "DELETE FROM sessions WHERE token_hash = ?1",
                params![session.token_hash],
            )
            .map(|_| ())
            .map_err(|_| ApiError::internal())
        })
        .await?;
    Ok(empty_response(StatusCode::NO_CONTENT))
}

pub async fn me(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let session = authenticate(&state, &headers).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "user": session.user }),
    ))
}

pub async fn get_sync(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    query: Result<Query<GetSyncQuery>, QueryRejection>,
) -> Result<Response, ApiError> {
    let session = authenticate(&state, &headers).await?;
    let Query(query) = query.map_err(|_| ApiError::bad_request())?;
    let user_id = session.user.id;
    let row = state
        .db
        .run(move |conn| {
            conn.query_row(
                "SELECT revision, updated_at, data FROM sync_docs WHERE user_id = ?1",
                params![user_id],
                |row| {
                    Ok((
                        row.get::<_, i64>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, String>(2)?,
                    ))
                },
            )
            .optional()
            .map_err(|_| ApiError::internal())
        })
        .await?;
    let Some((revision, updated_at, data)) = row else {
        if query.since == Some(0) {
            return Ok(empty_response(StatusCode::NOT_MODIFIED));
        }
        return Ok(json_response(
            StatusCode::OK,
            json!({ "revision": 0, "updatedAt": null, "data": null }),
        ));
    };
    let revision = u64::try_from(revision).map_err(|_| ApiError::internal())?;
    if query.since == Some(revision) {
        return Ok(empty_response(StatusCode::NOT_MODIFIED));
    }
    let data: Value = serde_json::from_str(&data).map_err(|_| ApiError::internal())?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "revision": revision, "updatedAt": updated_at, "data": data }),
    ))
}

pub async fn put_sync(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<PutSyncRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    let session = authenticate(&state, &headers).await?;
    let request = parse_json(payload)?;
    if !request.data.is_object() {
        return Err(ApiError::bad_request());
    }
    let serialized = serde_json::to_string(&request.data).map_err(|_| ApiError::internal())?;
    if serialized.len() > MAX_DATA_BYTES {
        return Err(ApiError::status(
            StatusCode::PAYLOAD_TOO_LARGE,
            "payload_too_large",
        ));
    }
    let user_id = session.user.id;
    let base_revision = request.base_revision;
    let is_v2 = crate::mobile::is_valid_v2_doc(&request.data);
    let has_conflict_cap = headers
        .get(crate::mobile::DESKTOP_CAPABILITY_HEADER)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|raw| {
            raw.split(',')
                .any(|item| item.trim() == crate::mobile::DESKTOP_CAPABILITY_FIELD_CONFLICT)
        });
    let has_shared_reminders_cap = headers
        .get(crate::mobile::DESKTOP_CAPABILITY_HEADER)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|raw| {
            raw.split(',').any(|item| {
                item.trim() == crate::mobile::reminders::DESKTOP_CAPABILITY_SHARED_REMINDERS
            })
        });
    let incoming_doc = request.data.clone();
    let protect_desktop_writes = state.mobile.protect_desktop_writes;
    let (revision, updated_at) = state
        .db
        .run(move |conn| {
            let transaction = conn
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(|_| ApiError::internal())?;
            if protect_desktop_writes {
                let mobile_enabled: Option<i64> = transaction
                    .query_row(
                        "SELECT enabled FROM mobile_accounts WHERE user_id = ?1",
                        params![user_id],
                        |row| row.get(0),
                    )
                    .optional()
                    .map_err(|_| ApiError::internal())?;
                if mobile_enabled == Some(1) && (!has_conflict_cap || !is_v2) {
                    return Err(ApiError::status(
                        StatusCode::UPGRADE_REQUIRED,
                        "upgrade_required",
                    ));
                }
                if mobile_enabled == Some(1)
                    && is_v2
                    && crate::mobile::reminders::detect_legacy_reminder_hazard(
                        &transaction,
                        user_id,
                        &incoming_doc,
                        has_shared_reminders_cap,
                    )?
                {
                    return Err(ApiError::status(
                        StatusCode::UPGRADE_REQUIRED,
                        "legacy_reminder_overwrite",
                    ));
                }
            }
            let existing = transaction
                .query_row(
                    "SELECT revision, updated_at, data FROM sync_docs WHERE user_id = ?1",
                    params![user_id],
                    |row| {
                        Ok((
                            row.get::<_, i64>(0)?,
                            row.get::<_, i64>(1)?,
                            row.get::<_, String>(2)?,
                        ))
                    },
                )
                .optional()
                .map_err(|_| ApiError::internal())?;
            let current = match existing.as_ref() {
                Some((revision, _, _)) => {
                    u64::try_from(*revision).map_err(|_| ApiError::internal())?
                }
                None => 0,
            };
            if base_revision != current {
                let (revision, updated_at, data) = match existing {
                    Some((revision, updated_at, data)) => {
                        let revision = u64::try_from(revision).map_err(|_| ApiError::internal())?;
                        let data = serde_json::from_str(&data).map_err(|_| ApiError::internal())?;
                        (revision, Some(updated_at), data)
                    }
                    None => (0, None, Value::Null),
                };
                return Err(ApiError::Conflict {
                    revision,
                    updated_at,
                    data,
                });
            }
            let next_revision = current + 1;
            let next_revision_i64 =
                i64::try_from(next_revision).map_err(|_| ApiError::internal())?;
            let timestamp = now_ms();
            transaction
                .execute(
                    "INSERT INTO sync_docs (user_id, revision, updated_at, data) \
                     VALUES (?1, ?2, ?3, ?4) \
                     ON CONFLICT(user_id) DO UPDATE SET \
                     revision = excluded.revision, updated_at = excluded.updated_at, data = excluded.data",
                    params![user_id, next_revision_i64, timestamp, serialized],
                )
                .map_err(|_| ApiError::internal())?;
            if is_v2 {
                crate::mobile::reminders::sync_reminder_plans_in_tx(
                    &transaction,
                    user_id,
                    &incoming_doc,
                    timestamp,
                )?;
            }
            transaction.commit().map_err(|_| ApiError::internal())?;
            Ok((next_revision, timestamp))
        })
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "revision": revision, "updatedAt": updated_at }),
    ))
}
