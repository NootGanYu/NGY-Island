use axum::http::StatusCode;
use serde_json::{json, Value};

use super::{add_tombstone, check_field_conflicts, OpOutcome, OperationRequest};
use crate::error::ApiError;
use crate::mobile::parse_ymd;

fn ensure_day_todos<'a>(doc: &'a mut Value, date: &str) -> Result<&'a mut Vec<Value>, ApiError> {
    let days = doc
        .get_mut("days")
        .and_then(Value::as_object_mut)
        .ok_or_else(ApiError::internal)?;
    if !days.contains_key(date) {
        days.insert(date.to_string(), json!({ "todos": [], "dailyNote": "" }));
    }
    days.get_mut(date)
        .and_then(|d| d.get_mut("todos"))
        .and_then(Value::as_array_mut)
        .ok_or_else(ApiError::internal)
}

fn add_day_tombstone(doc: &mut Value, date: &str, id: &str) {
    if let Some(days) = doc.pointer_mut("/removed/days").and_then(Value::as_object_mut) {
        let entry = days.entry(date.to_string()).or_insert_with(|| json!([]));
        if let Some(arr) = entry.as_array_mut() {
            if !arr.iter().any(|v| v.as_str() == Some(id)) {
                arr.push(Value::String(id.to_string()));
            }
        }
    }
}

pub(super) fn apply_todo_op(
    doc: &mut Value,
    req: &OperationRequest,
    today: &str,
    now: i64,
    revision: u64,
) -> Result<OpOutcome, ApiError> {
    let date = req.date.as_deref().unwrap_or(today);
    if parse_ymd(date).is_none() || date < today {
        // Past dates are strictly read-only on mobile.
        return Err(ApiError::status(StatusCode::FORBIDDEN, "readonly_history"));
    }
    // If an overdue scheduled todo with this id exists and is being mutated on today, migrate it once.
    if date == today && req.action != "create" {
        let maybe_due = doc
            .get_mut("scheduledTodos")
            .and_then(Value::as_array_mut)
            .and_then(|arr| {
                let pos = arr.iter().position(|t| {
                    t.get("id").and_then(Value::as_str) == Some(req.id.as_str())
                        && t.get("date").and_then(Value::as_str).is_some_and(|d| d <= today)
                })?;
                Some(arr.remove(pos))
            });
        if let Some(mut due) = maybe_due {
            add_tombstone(doc, "/removed/scheduled", &req.id);
            if let Some(obj) = due.as_object_mut() {
                obj.remove("date");
                obj.insert("completed".to_string(), Value::Bool(false));
            }
            let todos = ensure_day_todos(doc, today)?;
            if !todos.iter().any(|t| t.get("id").and_then(Value::as_str) == Some(req.id.as_str())) {
                todos.push(due);
            }
        }
    }

    match req.action.as_str() {
        "create" => {
            if date != today {
                return Err(ApiError::bad_request());
            }
            let title = req.changes.get("title").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).ok_or_else(ApiError::bad_request)?;
            let remind_at = req.changes.get("remindAt").and_then(Value::as_i64);
            let todos = ensure_day_todos(doc, today)?;
            if todos.iter().any(|t| t.get("id").and_then(Value::as_str) == Some(req.id.as_str())) {
                return Ok(OpOutcome {
                    changed: false,
                    target_id: req.id.clone(),
                    refresh_scopes: vec!["home", "todos"],
                });
            }
            let mut item = json!({
                "id": req.id,
                "title": title,
                "completed": false,
                "createdAt": now,
            });
            if let Some(ms) = remind_at {
                if let Some(map) = item.as_object_mut() {
                    map.insert("remindAt".to_string(), json!(ms));
                }
            }
            todos.push(item);
            Ok(OpOutcome {
                changed: true,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "todos"],
            })
        }
        "update" => {
            for key in req.changes.keys() {
                if !matches!(key.as_str(), "title" | "completed" | "remindAt" | "date") {
                    return Err(ApiError::bad_request());
                }
            }
            if let Some(target_date) = req.changes.get("date").and_then(Value::as_str) {
                if parse_ymd(target_date).is_none() || target_date < today {
                    return Err(ApiError::bad_request());
                }
                if target_date > today {
                    // Move from today to scheduledTodos (cannot store completed=true in scheduled).
                    let todos = ensure_day_todos(doc, date)?;
                    let Some(pos) = todos.iter().position(|t| t.get("id").and_then(Value::as_str) == Some(req.id.as_str())) else {
                        return Err(ApiError::custom(
                            StatusCode::CONFLICT,
                            json!({ "error": "deleted", "entity": "todo", "id": req.id }),
                        ));
                    };
                    let current_obj = todos[pos].as_object().cloned().ok_or_else(ApiError::internal)?;
                    check_field_conflicts("todo", &req.id, &current_obj, &req.base, &req.changes, revision)?;
                    let moved = todos.remove(pos);
                    add_day_tombstone(doc, date, &req.id);
                    let title = req
                        .changes
                        .get("title")
                        .and_then(Value::as_str)
                        .or_else(|| moved.get("title").and_then(Value::as_str))
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let created_at = moved.get("createdAt").and_then(Value::as_i64).unwrap_or(now);
                    let remind_at = match req.changes.get("remindAt") {
                        Some(Value::Null) => None,
                        Some(v) => v.as_i64(),
                        None => moved.get("remindAt").and_then(Value::as_i64),
                    };
                    let mut sched = json!({
                        "id": req.id,
                        "title": title,
                        "date": target_date,
                        "createdAt": created_at,
                    });
                    if let Some(ms) = remind_at {
                        if let Some(m) = sched.as_object_mut() {
                            m.insert("remindAt".to_string(), json!(ms));
                        }
                    }
                    if let Some(arr) = doc.get_mut("scheduledTodos").and_then(Value::as_array_mut) {
                        arr.push(sched);
                    }
                    return Ok(OpOutcome {
                        changed: true,
                        target_id: req.id.clone(),
                        refresh_scopes: vec!["home", "todos"],
                    });
                }
            }
            let todos = ensure_day_todos(doc, date)?;
            let Some(todo) = todos
                .iter_mut()
                .find(|t| t.get("id").and_then(Value::as_str) == Some(req.id.as_str()))
                .and_then(Value::as_object_mut)
            else {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "todo", "id": req.id }),
                ));
            };
            check_field_conflicts("todo", &req.id, todo, &req.base, &req.changes, revision)?;
            let mut changed = false;
            for (k, v) in &req.changes {
                if k == "date" {
                    continue;
                }
                if k == "remindAt" && v.is_null() {
                    if todo.remove("remindAt").is_some() {
                        changed = true;
                    }
                    continue;
                }
                if todo.get(k) != Some(v) {
                    todo.insert(k.clone(), v.clone());
                    changed = true;
                }
            }
            Ok(OpOutcome {
                changed,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "todos"],
            })
        }
        "delete" => {
            let todos = ensure_day_todos(doc, date)?;
            let before = todos.len();
            todos.retain(|t| t.get("id").and_then(Value::as_str) != Some(req.id.as_str()));
            let changed = todos.len() < before;
            add_day_tombstone(doc, date, &req.id);
            Ok(OpOutcome {
                changed,
                target_id: req.id.clone(),
                refresh_scopes: vec!["home", "todos"],
            })
        }
        _ => Err(ApiError::bad_request()),
    }
}

pub(super) fn apply_scheduled_op(
    doc: &mut Value,
    req: &OperationRequest,
    today: &str,
    now: i64,
    revision: u64,
) -> Result<OpOutcome, ApiError> {
    match req.action.as_str() {
        "create" => {
            let title = req.changes.get("title").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).ok_or_else(ApiError::bad_request)?;
            let date = req.changes.get("date").and_then(Value::as_str).ok_or_else(ApiError::bad_request)?;
            if parse_ymd(date).is_none() || date <= today {
                return Err(ApiError::bad_request());
            }
            let remind_at = req.changes.get("remindAt").and_then(Value::as_i64);
            let list = doc
                .get_mut("scheduledTodos")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            if list.iter().any(|t| t.get("id").and_then(Value::as_str) == Some(req.id.as_str())) {
                return Ok(OpOutcome {
                    changed: false,
                    target_id: req.id.clone(),
                    refresh_scopes: vec!["todos"],
                });
            }
            let mut item = json!({
                "id": req.id,
                "title": title,
                "date": date,
                "createdAt": now,
            });
            if let Some(ms) = remind_at {
                if let Some(m) = item.as_object_mut() {
                    m.insert("remindAt".to_string(), json!(ms));
                }
            }
            list.push(item);
            Ok(OpOutcome {
                changed: true,
                target_id: req.id.clone(),
                refresh_scopes: vec!["todos"],
            })
        }
        "update" => {
            for key in req.changes.keys() {
                if !matches!(key.as_str(), "title" | "date" | "remindAt") {
                    return Err(ApiError::bad_request());
                }
            }
            let list = doc
                .get_mut("scheduledTodos")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            let Some(pos) = list.iter().position(|t| t.get("id").and_then(Value::as_str) == Some(req.id.as_str())) else {
                return Err(ApiError::custom(
                    StatusCode::CONFLICT,
                    json!({ "error": "deleted", "entity": "scheduledTodo", "id": req.id }),
                ));
            };
            let current_obj = list[pos].as_object().cloned().ok_or_else(ApiError::internal)?;
            check_field_conflicts("scheduledTodo", &req.id, &current_obj, &req.base, &req.changes, revision)?;
            if let Some(new_date) = req.changes.get("date").and_then(Value::as_str) {
                if parse_ymd(new_date).is_none() || new_date < today {
                    return Err(ApiError::bad_request());
                }
                if new_date == today {
                    let moved = list.remove(pos);
                    add_tombstone(doc, "/removed/scheduled", &req.id);
                    let title = req
                        .changes
                        .get("title")
                        .and_then(Value::as_str)
                        .or_else(|| moved.get("title").and_then(Value::as_str))
                        .unwrap_or("")
                        .to_string();
                    let created_at = moved.get("createdAt").and_then(Value::as_i64).unwrap_or(now);
                    let remind_at = match req.changes.get("remindAt") {
                        Some(Value::Null) => None,
                        Some(v) => v.as_i64(),
                        None => moved.get("remindAt").and_then(Value::as_i64),
                    };
                    let mut todo = json!({
                        "id": req.id,
                        "title": title,
                        "completed": false,
                        "createdAt": created_at,
                    });
                    if let Some(ms) = remind_at {
                        if let Some(m) = todo.as_object_mut() {
                            m.insert("remindAt".to_string(), json!(ms));
                        }
                    }
                    ensure_day_todos(doc, today)?.push(todo);
                    return Ok(OpOutcome {
                        changed: true,
                        target_id: req.id.clone(),
                        refresh_scopes: vec!["home", "todos"],
                    });
                }
            }
            let item = list[pos].as_object_mut().ok_or_else(ApiError::internal)?;
            let mut changed = false;
            for (k, v) in &req.changes {
                if k == "remindAt" && v.is_null() {
                    if item.remove("remindAt").is_some() {
                        changed = true;
                    }
                    continue;
                }
                if item.get(k) != Some(v) {
                    item.insert(k.clone(), v.clone());
                    changed = true;
                }
            }
            Ok(OpOutcome {
                changed,
                target_id: req.id.clone(),
                refresh_scopes: vec!["todos"],
            })
        }
        "delete" => {
            let list = doc
                .get_mut("scheduledTodos")
                .and_then(Value::as_array_mut)
                .ok_or_else(ApiError::internal)?;
            let before = list.len();
            list.retain(|t| t.get("id").and_then(Value::as_str) != Some(req.id.as_str()));
            let changed = list.len() < before;
            add_tombstone(doc, "/removed/scheduled", &req.id);
            Ok(OpOutcome {
                changed,
                target_id: req.id.clone(),
                refresh_scopes: vec!["todos"],
            })
        }
        _ => Err(ApiError::bad_request()),
    }
}
