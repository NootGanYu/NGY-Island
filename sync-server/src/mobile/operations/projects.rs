use axum::http::StatusCode;
use serde_json::{json, Value};

use super::{add_tombstone, check_field_conflicts, OpOutcome, OperationRequest};
use crate::error::ApiError;

pub(super) fn apply_project_op(
    doc: &mut Value,
    req: &OperationRequest,
    now: i64,
    revision: u64,
) -> Result<OpOutcome, ApiError> {
    match req.action.as_str() {
        "create" => {
            let name = req.changes.get("name").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).ok_or_else(ApiError::bad_request)?;
            let description = req.changes.get("description").and_then(Value::as_str).unwrap_or("").trim();
            let projects = doc
                .pointer_mut("/plugins/projects")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            if projects.iter().any(|p| p.get("id").and_then(Value::as_str) == Some(req.id.as_str())) {
                return Ok(OpOutcome {
                    changed: false,
                    target_id: req.id.clone(),
                    refresh_scopes: vec!["home", "projects"],
                });
            }
            projects.insert(
                0,
                json!({
                    "id": req.id,
                    "name": name,
                    "description": description,
                    "createdAt": now,
                    "updatedAt": now,
                }),
            );
            Ok(OpOutcome {
                changed: true,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "projects"],
            })
        }
        "update" => {
            for key in req.changes.keys() {
                if !matches!(key.as_str(), "name" | "description") {
                    return Err(ApiError::bad_request());
                }
            }
            let projects = doc
                .pointer_mut("/plugins/projects")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            let Some(proj) = projects
                .iter_mut()
                .find(|p| p.get("id").and_then(Value::as_str) == Some(req.id.as_str()))
                .and_then(Value::as_object_mut)
            else {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "project", "id": req.id }),
                ));
            };
            check_field_conflicts("project", &req.id, proj, &req.base, &req.changes, revision)?;
            let mut changed = false;
            for (k, v) in &req.changes {
                if k == "name" && v.as_str().map(str::trim).is_none_or(str::is_empty) {
                    return Err(ApiError::bad_request());
                }
                if proj.get(k) != Some(v) {
                    proj.insert(k.clone(), v.clone());
                    changed = true;
                }
            }
            if changed {
                proj.insert("updatedAt".to_string(), json!(now));
            }
            Ok(OpOutcome {
                changed,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "projects"],
            })
        }
        // Whole-project deletion is desktop-only.
        "delete" => Err(ApiError::status(StatusCode::FORBIDDEN, "action_not_allowed")),
        _ => Err(ApiError::bad_request()),
    }
}

pub(super) fn apply_project_item_op(
    doc: &mut Value,
    req: &OperationRequest,
    now: i64,
    revision: u64,
) -> Result<OpOutcome, ApiError> {
    let parent_exists = |d: &Value, pid: &str| {
        d.pointer("/plugins/projects")
            .and_then(Value::as_array)
            .is_some_and(|arr| arr.iter().any(|p| p.get("id").and_then(Value::as_str) == Some(pid)))
    };

    match req.action.as_str() {
        "create" => {
            let pid = req
                .project_id
                .as_deref()
                .or_else(|| req.changes.get("projectId").and_then(Value::as_str))
                .ok_or_else(ApiError::bad_request)?;
            if !parent_exists(doc, pid) {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "project", "id": pid }),
                ));
            }
            let title = req.changes.get("title").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).ok_or_else(ApiError::bad_request)?;
            let note = req.changes.get("note").and_then(Value::as_str).unwrap_or("").trim();
            let status = req.changes.get("status").and_then(Value::as_str).unwrap_or("todo");
            if !matches!(status, "todo" | "inProgress" | "verify" | "done") {
                return Err(ApiError::bad_request());
            }
            let items = doc
                .pointer_mut("/plugins/items")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            if items.iter().any(|i| i.get("id").and_then(Value::as_str) == Some(req.id.as_str())) {
                return Ok(OpOutcome {
                    changed: false,
                    target_id: req.id.clone(),
                    refresh_scopes: vec!["home", "projects"],
                });
            }
            let item = json!({
                "id": req.id,
                "projectId": pid,
                "title": title,
                "note": note,
                "status": status,
                "createdAt": now,
                "updatedAt": now,
                "previousStatus": (status == "done").then_some("todo"),
                "completedAt": (status == "done").then_some(now),
            });
            items.insert(0, item);
            Ok(OpOutcome {
                changed: true,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "projects"],
            })
        }
        "update" => {
            for key in req.changes.keys() {
                if !matches!(key.as_str(), "title" | "note" | "status") {
                    return Err(ApiError::bad_request());
                }
            }
            let pid_check = req.project_id.clone();
            let item_parent: Option<String> = doc
                .pointer("/plugins/items")
                .and_then(Value::as_array)
                .and_then(|arr| arr.iter().find(|i| i.get("id").and_then(Value::as_str) == Some(req.id.as_str())))
                .and_then(|i| i.get("projectId").and_then(Value::as_str))
                .map(str::to_string);
            let Some(actual_pid) = item_parent else {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "projectItem", "id": req.id }),
                ));
            };
            if let Some(expected_pid) = pid_check {
                if expected_pid != actual_pid {
                    return Err(ApiError::bad_request());
                }
            }
            if !parent_exists(doc, &actual_pid) {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "project", "id": actual_pid }),
                ));
            }
            let items = doc
                .pointer_mut("/plugins/items")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            let Some(item) = items
                .iter_mut()
                .find(|i| i.get("id").and_then(Value::as_str) == Some(req.id.as_str()))
                .and_then(Value::as_object_mut)
            else {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "projectItem", "id": req.id }),
                ));
            };
            check_field_conflicts("projectItem", &req.id, item, &req.base, &req.changes, revision)?;
            let mut changed = false;
            for (k, v) in &req.changes {
                if k == "status" {
                    let next_status = v.as_str().ok_or_else(ApiError::bad_request)?;
                    if !matches!(next_status, "todo" | "inProgress" | "verify" | "done") {
                        return Err(ApiError::bad_request());
                    }
                    let prev = item.get("status").and_then(Value::as_str).unwrap_or("todo").to_string();
                    if prev != next_status {
                        if next_status == "done" {
                            item.insert("previousStatus".to_string(), json!(prev));
                            item.insert("completedAt".to_string(), json!(now));
                        } else {
                            item.insert("previousStatus".to_string(), Value::Null);
                            item.insert("completedAt".to_string(), Value::Null);
                        }
                        item.insert("status".to_string(), json!(next_status));
                        changed = true;
                    }
                    continue;
                }
                if k == "title" && v.as_str().map(str::trim).is_none_or(str::is_empty) {
                    return Err(ApiError::bad_request());
                }
                if item.get(k) != Some(v) {
                    item.insert(k.clone(), v.clone());
                    changed = true;
                }
            }
            if changed {
                item.insert("updatedAt".to_string(), json!(now));
            }
            Ok(OpOutcome {
                changed,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "projects"],
            })
        }
        "delete" => {
            let items = doc
                .pointer_mut("/plugins/items")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            let before = items.len();
            items.retain(|i| i.get("id").and_then(Value::as_str) != Some(req.id.as_str()));
            let changed = items.len() < before;
            add_tombstone(doc, "/plugins/removed/items", &req.id);
            Ok(OpOutcome {
                changed,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "projects"],
            })
        }
        _ => Err(ApiError::bad_request()),
    }
}
