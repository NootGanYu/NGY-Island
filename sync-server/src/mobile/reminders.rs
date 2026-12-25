//! Shared reminder plans, legacy snapshot protection, incremental delta sync,
//! device registration receipts, and per-instance mobile device management.

use std::collections::HashMap;
use std::sync::Arc;

use axum::extract::rejection::{JsonRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use axum::Json;
use rusqlite::{params, OptionalExtension, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::auth::now_ms;
use crate::error::ApiError;
use crate::handlers::{authenticate, empty_response, json_response, parse_json};
use crate::mobile::auth::authenticate_mobile;
use crate::AppState;

pub const DESKTOP_CAPABILITY_SHARED_REMINDERS: &str = "shared-reminders-v1";
pub const CLIENT_TYPE_WECHAT_MINI: &str = "wechat-mini";
pub const CLIENT_TYPE_ANDROID_APP: &str = "android-app";

#[derive(Debug, Clone)]
pub struct ExtractedTodoReminder {
    pub todo_id: String,
    pub business_date: String,
    pub remind_at: Option<i64>,
    pub completed: bool,
    pub deleted: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderDeltaQuery {
    pub since: Option<i64>,
    pub install_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostReceiptsRequest {
    pub install_id: String,
    pub permission_state: Option<String>,
    pub receipts: Vec<ReceiptItem>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptItem {
    pub todo_id: String,
    pub reminder_version: i64,
    pub status: String,
    pub reason: Option<String>,
    pub confirmed_at: Option<i64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInstanceView {
    pub install_id: String,
    pub client_type: String,
    pub device_label: String,
    pub active: bool,
    pub last_sync_at: Option<i64>,
    pub permission_state: String,
    pub revoked_at: Option<i64>,
}

/// Extracts all reminder-bearing todos (daily + scheduled) and removed tombstones from a v2 doc.
pub fn extract_todo_reminders_from_v2(doc: &Value) -> HashMap<String, ExtractedTodoReminder> {
    let mut map = HashMap::new();

    if let Some(days) = doc.get("days").and_then(Value::as_object) {
        for (date, day_obj) in days {
            if let Some(todos) = day_obj.get("todos").and_then(Value::as_array) {
                for todo in todos {
                    if todo.get("kind").and_then(Value::as_str) == Some("update") {
                        continue;
                    }
                    let Some(id) = todo.get("id").and_then(Value::as_str) else {
                        continue;
                    };
                    let remind_at = todo.get("remindAt").and_then(Value::as_i64);
                    let completed = todo
                        .get("completed")
                        .and_then(Value::as_bool)
                        .unwrap_or(false);
                    map.insert(
                        id.to_string(),
                        ExtractedTodoReminder {
                            todo_id: id.to_string(),
                            business_date: date.clone(),
                            remind_at,
                            completed,
                            deleted: false,
                        },
                    );
                }
            }
        }
    }

    if let Some(scheduled) = doc.get("scheduledTodos").and_then(Value::as_array) {
        for item in scheduled {
            let Some(id) = item.get("id").and_then(Value::as_str) else {
                continue;
            };
            let date = item
                .get("date")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let remind_at = item.get("remindAt").and_then(Value::as_i64);
            map.entry(id.to_string()).or_insert(ExtractedTodoReminder {
                todo_id: id.to_string(),
                business_date: date,
                remind_at,
                completed: false,
                deleted: false,
            });
        }
    }

    if let Some(removed) = doc.get("removed").and_then(Value::as_object) {
        if let Some(removed_days) = removed.get("days").and_then(Value::as_object) {
            for (date, ids) in removed_days {
                if let Some(arr) = ids.as_array() {
                    for id_val in arr {
                        if let Some(id) = id_val.as_str() {
                            map.entry(id.to_string()).or_insert(ExtractedTodoReminder {
                                todo_id: id.to_string(),
                                business_date: date.clone(),
                                remind_at: None,
                                completed: false,
                                deleted: true,
                            });
                        }
                    }
                }
            }
        }
    }

    if let Some(ids) = doc.pointer("/removed/scheduled").and_then(Value::as_array) {
        for id in ids.iter().filter_map(Value::as_str) {
            // Moves between lists keep the same identity. A live copy wins over the source tombstone.
            map.entry(id.to_owned())
                .or_insert_with(|| ExtractedTodoReminder {
                    todo_id: id.to_owned(),
                    business_date: String::new(),
                    remind_at: None,
                    completed: false,
                    deleted: true,
                });
        }
    }
    map
}

/// Ticket 07: Detects dangerous legacy desktop snapshots that would silently wipe or overwrite
/// active shared reminder plans when the client lacks `shared-reminders-v1`.
pub fn detect_legacy_reminder_hazard(
    tx: &Transaction<'_>,
    user_id: i64,
    incoming_doc: &Value,
    has_shared_reminders_cap: bool,
) -> Result<bool, ApiError> {
    if has_shared_reminders_cap || !tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM mobile_device_instances WHERE user_id=?1 AND client_type=?2 AND revoked_at IS NULL)",
        params![user_id,CLIENT_TYPE_ANDROID_APP], |row| row.get::<_,bool>(0)
    ).map_err(|_|ApiError::internal())? {
        return Ok(false);
    }

    let mut stmt = tx
        .prepare(
            "SELECT todo_id, remind_at \
             FROM reminder_plans \
             WHERE user_id = ?1 AND deleted = 0 AND completed = 0 AND remind_at IS NOT NULL",
        )
        .map_err(|_| ApiError::internal())?;
    let existing: Vec<(String, i64)> = stmt
        .query_map(params![user_id], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|_| ApiError::internal())?
        .collect::<Result<_, _>>()
        .map_err(|_| ApiError::internal())?;

    if existing.is_empty() {
        return Ok(false);
    }

    let incoming = extract_todo_reminders_from_v2(incoming_doc);
    for (todo_id, active_remind_at) in existing {
        match incoming.get(&todo_id) {
            Some(item)
                if !item.deleted && !item.completed && item.remind_at != Some(active_remind_at) =>
            {
                return Ok(true)
            }
            None => return Ok(true),
            _ => {}
        }
    }
    Ok(false)
}

/// Synchronizes `reminder_plans` and enqueues `reminder_pending_changes` for active Android App
/// instances inside the same SQLite write transaction as the business document update.
pub fn sync_reminder_plans_in_tx(
    tx: &Transaction<'_>,
    user_id: i64,
    doc: &Value,
    now: i64,
) -> Result<(), ApiError> {
    super::carryover::rebuild(tx, user_id, doc, now)?;
    let mut extracted = extract_todo_reminders_from_v2(doc);
    let mut old = tx
        .prepare("SELECT todo_id, business_date FROM reminder_plans WHERE user_id=?1 AND deleted=0")
        .map_err(|_| ApiError::internal())?;
    for row in old
        .query_map(params![user_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(|_| ApiError::internal())?
    {
        let (id, date) = row.map_err(|_| ApiError::internal())?;
        extracted
            .entry(id.clone())
            .or_insert(ExtractedTodoReminder {
                todo_id: id,
                business_date: date,
                remind_at: None,
                completed: false,
                deleted: true,
            });
    }
    let mut active_apps_stmt = tx
        .prepare(
            "SELECT install_id FROM mobile_device_instances \
             WHERE user_id = ?1 AND client_type = ?2 AND revoked_at IS NULL",
        )
        .map_err(|_| ApiError::internal())?;
    let active_apps: Vec<String> = active_apps_stmt
        .query_map(params![user_id, CLIENT_TYPE_ANDROID_APP], |row| row.get(0))
        .map_err(|_| ApiError::internal())?
        .collect::<Result<_, _>>()
        .map_err(|_| ApiError::internal())?;

    for (todo_id, item) in extracted {
        let existing: Option<(Option<i64>, i64, i64, i64)> = tx
            .query_row(
                "SELECT remind_at, reminder_version, completed, deleted \
                 FROM reminder_plans WHERE user_id = ?1 AND todo_id = ?2",
                params![user_id, todo_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .optional()
            .map_err(|_| ApiError::internal())?;

        if existing.is_none() && item.remind_at.is_none() {
            continue;
        }

        let (next_version, action) = match existing {
            None => (
                1_i64,
                Some(if item.completed { "complete" } else { "upsert" }),
            ),
            Some((prev_remind, prev_ver, prev_comp, prev_del)) => {
                let time_changed = prev_remind != item.remind_at;
                let comp_changed = (prev_comp != 0) != item.completed;
                let del_changed = (prev_del != 0) != item.deleted;
                if !time_changed && !comp_changed && !del_changed {
                    continue;
                }
                let ver = if time_changed { prev_ver + 1 } else { prev_ver };
                let act = if item.deleted {
                    "delete"
                } else if item.completed {
                    "complete"
                } else if item.remind_at.is_none() {
                    "clear"
                } else {
                    "upsert"
                };
                (ver, Some(act))
            }
        };

        tx.execute(
            "INSERT INTO reminder_plans \
             (user_id, todo_id, business_date, remind_at, reminder_version, completed, deleted, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) \
             ON CONFLICT(user_id, todo_id) DO UPDATE SET \
             business_date = excluded.business_date, \
             remind_at = excluded.remind_at, \
             reminder_version = excluded.reminder_version, \
             completed = excluded.completed, \
             deleted = excluded.deleted, \
             updated_at = excluded.updated_at",
            params![
                user_id,
                todo_id,
                item.business_date,
                item.remind_at,
                next_version,
                if item.completed { 1 } else { 0 },
                if item.deleted { 1 } else { 0 },
                now,
            ],
        )
        .map_err(|_| ApiError::internal())?;

        if let Some(act) = action {
            for install_id in &active_apps {
                tx.execute(
                    "INSERT INTO reminder_pending_changes \
                     (user_id, install_id, todo_id, reminder_version, action, created_at, acked_at) \
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)",
                    params![user_id, install_id, todo_id, next_version, act, now],
                )
                .map_err(|_| ApiError::internal())?;
            }
        }
    }

    Ok(())
}

fn require_install(
    tx: &Transaction<'_>,
    session: &crate::mobile::auth::MobileSession,
    install: &str,
) -> Result<(), ApiError> {
    let matches:bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM mobile_device_instances d JOIN mobile_sessions s ON d.session_id=s.id
        JOIN mobile_accounts a ON a.user_id=s.user_id
        WHERE d.install_id=?1 AND d.user_id=?2 AND d.session_id=?3 AND d.client_type=?4 AND d.revoked_at IS NULL
        AND s.revoked_at IS NULL AND s.expires_at>?5 AND a.enabled=1 AND a.auth_generation=s.auth_generation)",
        params![install, session.user_id, session.session_id, CLIENT_TYPE_ANDROID_APP, now_ms()],|r|r.get(0)
    ).map_err(|_|ApiError::internal())?;
    if !matches {
        return Err(ApiError::status(
            StatusCode::FORBIDDEN,
            "unknown_device_instance",
        ));
    }
    Ok(())
}

/// Ticket 10: Lightweight incremental reminder delta endpoint for foreground 30s & WorkManager 15m.
pub async fn get_reminders_delta(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    query: Result<Query<ReminderDeltaQuery>, QueryRejection>,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    let Query(query) = query.map_err(|_| ApiError::bad_request())?;
    let since = query.since.unwrap_or(0);
    let user_id = session.user_id;
    let install_id = query
        .install_id
        .filter(|s| !s.is_empty())
        .ok_or_else(ApiError::bad_request)?;
    let now = now_ms();

    let (plans, pending, server_revision) = state
        .db
        .run(move |conn| {
            let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|_| ApiError::internal())?;
            require_install(&tx,&session,&install_id)?;
            {
                let iid = &install_id;
                tx.execute(
                    "UPDATE mobile_device_instances SET last_sync_at = ?3, updated_at = ?3 \
                     WHERE user_id = ?1 AND install_id = ?2 AND revoked_at IS NULL",
                    params![user_id, iid, now],
                )
                .map_err(|_| ApiError::internal())?;
            }
            let revision: i64 = tx
                .query_row(
                    "SELECT COALESCE((SELECT revision FROM sync_docs WHERE user_id = ?1), 0)",
                    params![user_id],
                    |row| row.get(0),
                )
                .map_err(|_| ApiError::internal())?;

            let mut stmt = tx
                .prepare(
                    "SELECT todo_id, business_date, remind_at, reminder_version, completed, deleted, updated_at \
                     FROM reminder_plans p \
                     WHERE user_id = ?1 AND (updated_at >= ?2 OR EXISTS (SELECT 1 FROM reminder_pending_changes q \
                       WHERE q.user_id=p.user_id AND q.install_id=?3 AND q.acked_at IS NULL AND q.todo_id=p.todo_id)) \
                     ORDER BY updated_at ASC",
                )
                .map_err(|_| ApiError::internal())?;
            let plans: Vec<Value> = stmt
                .query_map(params![user_id, since,install_id], |row| {
                    Ok(json!({
                        "todoId": row.get::<_, String>(0)?,
                        "businessDate": row.get::<_, String>(1)?,
                        "remindAt": row.get::<_, Option<i64>>(2)?,
                        "reminderVersion": row.get::<_, i64>(3)?,
                        "completed": row.get::<_, i64>(4)? != 0,
                        "deleted": row.get::<_, i64>(5)? != 0,
                        "updatedAt": row.get::<_, i64>(6)?,
                    }))
                })
                .map_err(|_| ApiError::internal())?
                .collect::<Result<_,_>>().map_err(|_|ApiError::internal())?;

            let pending: Vec<Value> = {
                let mut pstmt = tx
                    .prepare(
                        "SELECT id, todo_id, reminder_version, action, created_at \
                         FROM reminder_pending_changes \
                         WHERE user_id = ?1 AND install_id = ?2 AND acked_at IS NULL \
                         ORDER BY id ASC",
                    )
                    .map_err(|_| ApiError::internal())?;
                let rows = pstmt
                    .query_map(params![user_id, install_id], |row| {
                        Ok(json!({
                            "changeId": row.get::<_, i64>(0)?,
                            "todoId": row.get::<_, String>(1)?,
                            "reminderVersion": row.get::<_, i64>(2)?,
                            "action": row.get::<_, String>(3)?,
                            "createdAt": row.get::<_, i64>(4)?,
                        }))
                    })
                    .map_err(|_| ApiError::internal())?
                    .collect::<Result<_,_>>().map_err(|_|ApiError::internal())?;
                rows
            };

            drop(stmt);
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok((plans, pending, revision))
        })
        .await?;

    Ok(json_response(
        StatusCode::OK,
        json!({
            "revision": server_revision,
            "serverTime": now,
            "plans": plans,
            "pendingChanges": pending,
        }),
    ))
}

/// Ticket 11: Mobile device reports reminder registration/cancellation receipts.
/// Stale receipts (older than current version) or revoked device receipts are ignored/rejected.
pub async fn post_reminder_receipts(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<PostReceiptsRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    let req = parse_json(payload)?;
    let install_id = req.install_id.trim().to_string();
    if install_id.is_empty() || install_id.len() > 128 {
        return Err(ApiError::bad_request());
    }
    let user_id = session.user_id;
    let now = now_ms();

    let (accepted, stale_ignored) = state
        .db
        .run(move |conn| {
            let tx = conn
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(|_| ApiError::internal())?;
            require_install(&tx,&session,&install_id)?;
            if let Some(perm_state) = req.permission_state {
                tx.execute(
                    "UPDATE mobile_device_instances SET permission_state = ?3, last_sync_at = ?4, updated_at = ?4 \
                     WHERE user_id = ?1 AND install_id = ?2",
                    params![user_id, install_id, perm_state, now],
                )
                .map_err(|_| ApiError::internal())?;
            }

            let mut accepted = 0_usize;
            let mut stale_ignored = 0_usize;

            for item in req.receipts {
                if !matches!(item.status.as_str(),"registered"|"cancelled"|"restricted"|"fired"|"missed") {
                    return Err(ApiError::bad_request());
                }
                let current: Option<(i64,bool)> = tx.query_row(
                    "SELECT reminder_version,remind_at IS NOT NULL AND completed=0 AND deleted=0 FROM reminder_plans WHERE user_id=?1 AND todo_id=?2",
                    params![user_id,item.todo_id], |row|Ok((row.get(0)?,row.get(1)?))
                ).optional().map_err(|_|ApiError::internal())?;
                let Some((version,active)) = current else { stale_ignored+=1; continue };
                if version != item.reminder_version || (active && item.status=="cancelled") || (!active && item.status!="cancelled") {
                    stale_ignored+=1; continue;
                }
                let confirmed_at = item.confirmed_at.unwrap_or(now).min(now);
                tx.execute(
                    "INSERT INTO reminder_device_receipts \
                     (user_id, install_id, todo_id, confirmed_version, status, reason, confirmed_at) \
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) \
                     ON CONFLICT(user_id, install_id, todo_id) DO UPDATE SET \
                     confirmed_version = excluded.confirmed_version, \
                     status = excluded.status, \
                     reason = excluded.reason, \
                     confirmed_at = excluded.confirmed_at",
                    params![
                        user_id,
                        install_id,
                        item.todo_id,
                        item.reminder_version,
                        item.status,
                        item.reason,
                        confirmed_at,
                    ],
                )
                .map_err(|_| ApiError::internal())?;

                if item.status == "restricted" {
                    accepted += 1;
                    continue;
                }
                tx.execute(
                    "UPDATE reminder_pending_changes SET acked_at = ?5 \
                     WHERE user_id = ?1 AND install_id = ?2 AND todo_id = ?3 \
                     AND reminder_version <= ?4 AND acked_at IS NULL",
                    params![user_id, install_id, item.todo_id, item.reminder_version, now],
                )
                .map_err(|_| ApiError::internal())?;
                accepted += 1;
            }

            tx.commit().map_err(|_| ApiError::internal())?;
            Ok((accepted, stale_ignored))
        })
        .await?;

    Ok(json_response(
        StatusCode::OK,
        json!({
            "accepted": accepted,
            "staleIgnored": stale_ignored,
            "serverTime": now,
        }),
    ))
}

/// Ticket 12 & 13: Desktop lists authorized mini-program sessions and Android App instances
/// along with per-todo reminder confirmation states.
pub async fn get_desktop_mobile_devices(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let desktop = authenticate(&state, &headers).await?;
    let user_id = desktop.user.id;

    let (devices, plans, receipts) = state
        .db
        .run(move |conn| {
            let mut dstmt = conn
                .prepare(
                    "SELECT install_id, client_type, device_label, last_sync_at, permission_state, revoked_at, \
                     EXISTS (SELECT 1 FROM mobile_sessions s WHERE s.id=mobile_device_instances.session_id AND s.revoked_at IS NULL AND s.expires_at>?2) \
                     FROM mobile_device_instances WHERE user_id = ?1 ORDER BY updated_at DESC",
                )
                .map_err(|_| ApiError::internal())?;
            let devices: Vec<DeviceInstanceView> = dstmt
                .query_map(params![user_id,now_ms()], |row| {
                    let revoked_at: Option<i64> = row.get(5)?;
                    Ok(DeviceInstanceView {
                        install_id: row.get(0)?,
                        client_type: row.get(1)?,
                        device_label: row.get(2)?,
                        active: revoked_at.is_none() && row.get::<_,bool>(6)?,
                        last_sync_at: row.get(3)?,
                        permission_state: row.get(4)?,
                        revoked_at,
                    })
                })
                .map_err(|_| ApiError::internal())?
                .collect::<Result<_,_>>().map_err(|_|ApiError::internal())?;

            let mut pstmt = conn
                .prepare(
                    "SELECT todo_id, business_date, remind_at, reminder_version, completed, deleted, updated_at \
                     FROM reminder_plans WHERE user_id = ?1",
                )
                .map_err(|_| ApiError::internal())?;
            let plans: Vec<Value> = pstmt
                .query_map(params![user_id], |row| {
                    Ok(json!({
                        "todoId": row.get::<_, String>(0)?,
                        "businessDate": row.get::<_, String>(1)?,
                        "remindAt": row.get::<_, Option<i64>>(2)?,
                        "reminderVersion": row.get::<_, i64>(3)?,
                        "completed": row.get::<_, i64>(4)? != 0,
                        "deleted": row.get::<_, i64>(5)? != 0,
                        "updatedAt": row.get::<_, i64>(6)?,
                    }))
                })
                .map_err(|_| ApiError::internal())?
                .collect::<Result<_,_>>().map_err(|_|ApiError::internal())?;

            let mut rstmt = conn
                .prepare(
                    "SELECT install_id, todo_id, confirmed_version, status, reason, confirmed_at \
                     FROM reminder_device_receipts WHERE user_id = ?1",
                )
                .map_err(|_| ApiError::internal())?;
            let receipts: Vec<Value> = rstmt
                .query_map(params![user_id], |row| {
                    Ok(json!({
                        "installId": row.get::<_, String>(0)?,
                        "todoId": row.get::<_, String>(1)?,
                        "confirmedVersion": row.get::<_, i64>(2)?,
                        "status": row.get::<_, String>(3)?,
                        "reason": row.get::<_, Option<String>>(4)?,
                        "confirmedAt": row.get::<_, i64>(5)?,
                    }))
                })
                .map_err(|_| ApiError::internal())?
                .collect::<Result<_,_>>().map_err(|_|ApiError::internal())?;

            Ok((devices, plans, receipts))
        })
        .await?;

    Ok(json_response(
        StatusCode::OK,
        json!({
            "devices": devices,
            "plans": plans,
            "receipts": receipts,
        }),
    ))
}

/// Ticket 12: Revoke a single mobile install instance without affecting other devices or WeChat mini-program.
pub async fn revoke_mobile_device_instance(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(install_id): Path<String>,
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
            let session_id: Option<String> = tx
                .query_row(
                    "SELECT session_id FROM mobile_device_instances \
                     WHERE user_id = ?1 AND install_id = ?2",
                    params![user_id, install_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|_| ApiError::internal())?
                .flatten();

            tx.execute(
                "UPDATE mobile_device_instances SET revoked_at = ?3, updated_at = ?3 \
                 WHERE user_id = ?1 AND install_id = ?2 AND revoked_at IS NULL",
                params![user_id, install_id, now],
            )
            .map_err(|_| ApiError::internal())?;

            if let Some(sid) = session_id {
                tx.execute(
                    "UPDATE mobile_sessions SET revoked_at = ?2 WHERE id = ?1 AND user_id = ?3 AND revoked_at IS NULL",
                    params![sid, now, user_id],
                )
                .map_err(|_| ApiError::internal())?;
            }
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok(())
        })
        .await?;

    Ok(empty_response(StatusCode::NO_CONTENT))
}
