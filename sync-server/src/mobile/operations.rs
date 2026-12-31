//! Single-action atomic mobile writes with idempotency, field-level conflict checks, and tombstones.

mod projects;
mod todos;

use projects::{apply_project_item_op, apply_project_op};
use todos::{apply_scheduled_op, apply_todo_op};
use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use axum::Json;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::auth::{hash_token, now_ms};
use crate::error::ApiError;
use crate::handlers::{bearer_token, json_response, parse_json};
use crate::mobile::auth::authenticate_mobile_in_tx;
use crate::mobile::{
    civil_date_from_ms, format_ymd, is_valid_v2_doc, timezone_offset_minutes,
    MAX_AMOUNT_CENTS,
};
use crate::{AppState, MAX_DATA_BYTES};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationRequest {
    operation_id: String,
    entity: String,
    action: String,
    id: String,
    #[serde(default)]
    date: Option<String>,
    #[serde(default)]
    project_id: Option<String>,
    #[serde(default)]
    base: Map<String, Value>,
    #[serde(default)]
    changes: Map<String, Value>,
}

struct OpOutcome {
    changed: bool,
    target_id: String,
    refresh_scopes: Vec<&'static str>,
}

fn hash_request(req: &OperationRequest) -> String {
    let canonical = json!({
        "entity": req.entity,
        "action": req.action,
        "id": req.id,
        "date": req.date,
        "projectId": req.project_id,
        "base": req.base,
        "changes": req.changes,
    });
    let bytes = serde_json::to_vec(&canonical).unwrap_or_default();
    URL_SAFE_NO_PAD.encode(Sha256::digest(&bytes))
}

fn add_tombstone(doc: &mut Value, pointer: &str, id: &str) {
    if let Some(arr) = doc.pointer_mut(pointer).and_then(Value::as_array_mut) {
        if !arr.iter().any(|v| v.as_str() == Some(id)) {
            arr.push(Value::String(id.to_string()));
        }
    }
}

fn check_field_conflicts(
    entity: &str,
    id: &str,
    current: &Map<String, Value>,
    base: &Map<String, Value>,
    changes: &Map<String, Value>,
    revision: u64,
) -> Result<(), ApiError> {
    let mut conflicts = Vec::new();
    for (field, desired) in changes {
        let server_val = current.get(field).cloned().unwrap_or(Value::Null);
        let base_val = base.get(field).cloned().unwrap_or(Value::Null);
        if server_val == base_val || server_val == *desired {
            continue;
        }
        conflicts.push(json!({
            "field": field,
            "serverValue": server_val,
        }));
    }
    if !conflicts.is_empty() {
        return Err(ApiError::custom(
            StatusCode::CONFLICT,
            json!({
                "error": "field_conflict",
                "entity": entity,
                "id": id,
                "revision": revision,
                "conflicts": conflicts,
            }),
        ));
    }
    Ok(())
}

fn create_ledger_category(doc: &mut Value, req: &OperationRequest) -> Result<OpOutcome, ApiError> {
    if req.action != "create"
        || !req.base.is_empty()
        || req.date.is_some()
        || req.project_id.is_some()
        || req.changes.len() != 2
    {
        return Err(ApiError::bad_request());
    }
    let kind = req.changes.get("kind").and_then(Value::as_str)
        .filter(|v| matches!(*v, "expense" | "income"))
        .ok_or_else(ApiError::bad_request)?;
    let name = req.changes.get("name").and_then(Value::as_str).map(str::trim)
        .filter(|v| !v.is_empty() && !v.chars().any(char::is_control) && v.encode_utf16().count() <= 32)
        .ok_or_else(ApiError::bad_request)?;
    let categories = doc.pointer_mut("/plugins/bookkeeping/categories")
        .and_then(Value::as_object_mut)
        .ok_or_else(ApiError::bad_request)?;
    let names = categories.entry(kind).or_insert_with(|| json!([]))
        .as_array_mut().ok_or_else(ApiError::bad_request)?;
    let changed = !names.iter().any(|v| v.as_str().map(str::trim) == Some(name));
    if changed {
        names.push(json!(name));
    }
    Ok(OpOutcome {
        changed,
        target_id: req.id.clone(),
        refresh_scopes: vec!["ledger"],
    })
}

fn apply_ledger_op(
    doc: &mut Value,
    req: &OperationRequest,
    revision: u64,
) -> Result<OpOutcome, ApiError> {
    let removed_has_id = doc
        .pointer("/plugins/removed/records")
        .and_then(Value::as_array)
        .is_some_and(|arr| arr.iter().any(|v| v.as_str() == Some(req.id.as_str())));

    match req.action.as_str() {
        "create" => {
            let kind = req.changes.get("kind").and_then(Value::as_str).ok_or_else(ApiError::bad_request)?;
            if kind != "expense" && kind != "income" {
                return Err(ApiError::bad_request());
            }
            let amount_cents = req.changes.get("amountCents").and_then(Value::as_i64).ok_or_else(ApiError::bad_request)?;
            if amount_cents <= 0 || amount_cents > MAX_AMOUNT_CENTS {
                return Err(ApiError::bad_request());
            }
            let category = req.changes.get("category").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).ok_or_else(ApiError::bad_request)?;
            let note = req.changes.get("note").and_then(Value::as_str).unwrap_or("").trim();
            let occurred_at = req.changes.get("occurredAt").and_then(Value::as_i64).filter(|&v| v >= 0).ok_or_else(ApiError::bad_request)?;
            let valid_cat = doc
                .pointer(&format!("/plugins/bookkeeping/categories/{kind}"))
                .and_then(Value::as_array)
                .is_some_and(|arr| arr.iter().any(|v| v.as_str() == Some(category)));
            if !valid_cat {
                return Err(ApiError::status(StatusCode::BAD_REQUEST, "invalid_category"));
            }
            let records = doc
                .pointer_mut("/plugins/bookkeeping/records")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            if records.iter().any(|r| r.get("id").and_then(Value::as_str) == Some(req.id.as_str())) {
                return Ok(OpOutcome {
                    changed: false,
                    target_id: req.id.clone(),
                    refresh_scopes: vec!["home", "ledger"],
                });
            }
            records.insert(
                0,
                json!({
                    "id": req.id,
                    "kind": kind,
                    "amountCents": amount_cents,
                    "category": category,
                    "note": note,
                    "occurredAt": occurred_at,
                }),
            );
            Ok(OpOutcome {
                changed: true,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "ledger"],
            })
        }
        "update" => {
            if removed_has_id {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "ledgerRecord", "id": req.id }),
                ));
            }
            for key in req.changes.keys() {
                if !matches!(key.as_str(), "kind" | "amountCents" | "category" | "note" | "occurredAt") {
                    return Err(ApiError::bad_request());
                }
            }
            if req.changes.is_empty() {
                return Err(ApiError::bad_request());
            }
            let records = doc
                .pointer_mut("/plugins/bookkeeping/records")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            let Some(record) = records
                .iter_mut()
                .find(|r| r.get("id").and_then(Value::as_str) == Some(req.id.as_str()))
                .and_then(Value::as_object_mut)
            else {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "ledgerRecord", "id": req.id }),
                ));
            };
            check_field_conflicts("ledgerRecord", &req.id, record, &req.base, &req.changes, revision)?;
            let mut changed = false;
            for (k, v) in &req.changes {
                match k.as_str() {
                    "kind" => {
                        let s = v.as_str().ok_or_else(ApiError::bad_request)?;
                        if s != "expense" && s != "income" {
                            return Err(ApiError::bad_request());
                        }
                    }
                    "amountCents" => {
                        let c = v.as_i64().ok_or_else(ApiError::bad_request)?;
                        if c <= 0 || c > MAX_AMOUNT_CENTS {
                            return Err(ApiError::bad_request());
                        }
                    }
                    "category" => {
                        let s = v.as_str().map(str::trim).filter(|s| !s.is_empty()).ok_or_else(ApiError::bad_request)?;
                        if record.get(k).and_then(Value::as_str) != Some(s) {
                            record.insert(k.clone(), Value::String(s.to_string()));
                            changed = true;
                        }
                        continue;
                    }
                    "occurredAt" => {
                        if v.as_i64().is_none_or(|ms| ms < 0) {
                            return Err(ApiError::bad_request());
                        }
                    }
                    "note" => {
                        if !v.is_string() {
                            return Err(ApiError::bad_request());
                        }
                    }
                    _ => return Err(ApiError::bad_request()),
                }
                if record.get(k) != Some(v) {
                    record.insert(k.clone(), v.clone());
                    changed = true;
                }
            }
            Ok(OpOutcome {
                changed,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "ledger"],
            })
        }
        "delete" => {
            let records = doc
                .pointer_mut("/plugins/bookkeeping/records")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            let before = records.len();
            records.retain(|r| r.get("id").and_then(Value::as_str) != Some(req.id.as_str()));
            let removed_now = records.len() < before;
            add_tombstone(doc, "/plugins/removed/records", &req.id);
            Ok(OpOutcome {
                changed: removed_now || !removed_has_id,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "ledger"],
            })
        }
        _ => Err(ApiError::bad_request()),
    }
}

pub async fn post_operation(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<OperationRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    if !state.mobile.enabled {
        return Err(ApiError::status(
            StatusCode::SERVICE_UNAVAILABLE,
            "mobile_disabled",
        ));
    }
    let token = bearer_token(&headers)?;
    let token_hash = hash_token(&token);
    let req = parse_json(payload)?;
    if req.operation_id.trim().is_empty()
        || req.operation_id.len() > 128
        || req.id.trim().is_empty()
        || req.id.len() > 128
    {
        return Err(ApiError::bad_request());
    }
    let req_hash = hash_request(&req);
    let now = now_ms();
    let allowed_emails = state.mobile.allowed_emails.clone();

    let response_value = state
        .db
        .run(move |conn| {
            let tx = conn
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(|_| ApiError::internal())?;
            // Re-authenticate inside the write transaction so concurrent revocation blocks queued writes.
            let session = authenticate_mobile_in_tx(&tx, &token_hash, now)?;
            if let Some(ref allowed) = allowed_emails {
                if !allowed.iter().any(|e| e == &session.email) {
                    return Err(ApiError::status(StatusCode::FORBIDDEN, "not_eligible"));
                }
            }

            if req.entity == "ledgerCategory" {
                let android: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM mobile_device_instances WHERE user_id=?1 \
                     AND session_id=?2 AND client_type=?3 AND revoked_at IS NULL)",
                    params![session.user_id, session.session_id, super::reminders::CLIENT_TYPE_ANDROID_APP],
                    |row| row.get(0),
                ).map_err(|_| ApiError::internal())?;
                if !android {
                    return Err(ApiError::status(StatusCode::FORBIDDEN, "unknown_device_instance"));
                }
            }

            // Idempotency / replay check.
            let existing_op: Option<(String, String)> = tx
                .query_row(
                    "SELECT request_hash, response_json FROM mobile_operations \
                     WHERE user_id = ?1 AND operation_id = ?2",
                    params![session.user_id, req.operation_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()
                .map_err(|_| ApiError::internal())?;
            if let Some((stored_hash, stored_resp)) = existing_op {
                if stored_hash != req_hash {
                    return Err(ApiError::status(
                        StatusCode::CONFLICT,
                        "operation_id_conflict",
                    ));
                }
                let val: Value =
                    serde_json::from_str(&stored_resp).map_err(|_| ApiError::internal())?;
                tx.commit().map_err(|_| ApiError::internal())?;
                return Ok(val);
            }

            let row: Option<(i64, String)> = tx
                .query_row(
                    "SELECT revision, data FROM sync_docs WHERE user_id = ?1",
                    params![session.user_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()
                .map_err(|_| ApiError::internal())?;
            let Some((rev_i64, raw)) = row else {
                return Err(ApiError::status(
                    StatusCode::PRECONDITION_FAILED,
                    "v2_sync_required",
                ));
            };
            let current_rev = u64::try_from(rev_i64).map_err(|_| ApiError::internal())?;
            let mut doc: Value = serde_json::from_str(&raw).map_err(|_| ApiError::internal())?;
            if !is_valid_v2_doc(&doc) {
                return Err(ApiError::status(
                    StatusCode::PRECONDITION_FAILED,
                    "v2_sync_required",
                ));
            }

            let offset = timezone_offset_minutes(&session.timezone);
            let (cy, cm, cd) = civil_date_from_ms(now, offset);
            let today = format_ymd(cy, cm, cd);

            let mut req = req;
            if req.entity=="todo" && req.action=="update" && req.changes.len()==1 && req.changes.get("completed")==Some(&Value::Bool(true)) {
                if let Some(date)=req.date.as_deref().filter(|date| *date < today.as_str()) {
                    req.id=super::carryover::resolve(&tx, session.user_id, &req.id, date, &today)?;
                    req.date=Some(today.clone());
                }
            }
            let outcome = match req.entity.as_str() {
                "ledgerCategory" => create_ledger_category(&mut doc, &req)?,
                "ledgerRecord" => apply_ledger_op(&mut doc, &req, current_rev)?,
                "todo" => apply_todo_op(&mut doc, &req, &today, now, current_rev)?,
                "scheduledTodo" => apply_scheduled_op(&mut doc, &req, &today, now, current_rev)?,
                "project" => apply_project_op(&mut doc, &req, now, current_rev)?,
                "projectItem" => apply_project_item_op(&mut doc, &req, now, current_rev)?,
                _ => return Err(ApiError::bad_request()),
            };

            let next_rev = if outcome.changed {
                let serialized =
                    serde_json::to_string(&doc).map_err(|_| ApiError::internal())?;
                if serialized.len() > MAX_DATA_BYTES {
                    return Err(ApiError::status(
                        StatusCode::PAYLOAD_TOO_LARGE,
                        "payload_too_large",
                    ));
                }
                let bumped = current_rev + 1;
                let bumped_i64 = i64::try_from(bumped).map_err(|_| ApiError::internal())?;
                tx.execute(
                    "UPDATE sync_docs SET revision = ?2, updated_at = ?3, data = ?4 WHERE user_id = ?1",
                    params![session.user_id, bumped_i64, now, serialized],
                )
                .map_err(|_| ApiError::internal())?;
                if req.entity == "todo" || req.entity == "scheduledTodo" {
                    crate::mobile::reminders::sync_reminder_plans_in_tx(
                        &tx,
                        session.user_id,
                        &doc,
                        now,
                    )?;
                }
                bumped
            } else {
                current_rev
            };

            let receipt = json!({
                "operationId": req.operation_id,
                "status": if outcome.changed { "applied" } else { "noop" },
                "entity": req.entity,
                "action": req.action,
                "id": outcome.target_id,
                "revision": next_rev,
                "updatedAt": now,
                "refreshScopes": outcome.refresh_scopes,
            });
            let receipt_str =
                serde_json::to_string(&receipt).map_err(|_| ApiError::internal())?;
            let next_rev_i64 = i64::try_from(next_rev).map_err(|_| ApiError::internal())?;
            tx.execute(
                "INSERT INTO mobile_operations \
                 (user_id, operation_id, request_hash, entity, action, target_id, revision, response_json, created_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    session.user_id,
                    req.operation_id,
                    req_hash,
                    req.entity,
                    req.action,
                    outcome.target_id,
                    next_rev_i64,
                    receipt_str,
                    now,
                ],
            )
            .map_err(|_| ApiError::internal())?;
            tx.commit().map_err(|_| ApiError::internal())?;
            Ok(receipt)
        })
        .await?;

    Ok(json_response(StatusCode::OK, response_value))
}
