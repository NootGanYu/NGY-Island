//! Whitelisted read-only projections for the WeChat Mini Program.
//! Never serializes raw `days`, `plugins`, `dailyNote`, `showInCollapsed`, preferences, or switches.

use std::collections::{BTreeMap, HashSet};
use std::sync::Arc;

use axum::extract::rejection::QueryRejection;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::Response;
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::auth::now_ms;
use crate::error::ApiError;
use crate::handlers::{empty_response, json_response};
use crate::mobile::auth::authenticate_mobile;
use crate::mobile::{
    civil_date_from_ms, etag_of, format_ym, format_ymd, is_valid_v2_doc, shift_date_days,
    timezone_offset_minutes,
};
use crate::AppState;

const MAX_PAGE_LIMIT: usize = 50;
const DEFAULT_PAGE_LIMIT: usize = 20;

#[derive(Deserialize)]
pub struct LedgerQuery {
    year: Option<i32>,
    month: Option<String>,
    cursor: Option<usize>,
    limit: Option<usize>,
}

#[derive(Deserialize)]
pub struct TodosQuery {
    view: String,
    cursor: Option<usize>,
    limit: Option<usize>,
    days: Option<usize>,
}

#[derive(Deserialize)]
pub struct PageQuery {
    cursor: Option<usize>,
    limit: Option<usize>,
}

async fn load_v2_doc(state: &AppState, user_id: i64) -> Result<(u64, Value), ApiError> {
    let row: Option<(i64, String)> = state
        .db
        .run(move |conn| {
            conn.query_row(
                "SELECT revision, data FROM sync_docs WHERE user_id = ?1",
                params![user_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|_| ApiError::internal())
        })
        .await?;
    let Some((rev, raw)) = row else {
        return Err(ApiError::status(
            StatusCode::PRECONDITION_FAILED,
            "v2_sync_required",
        ));
    };
    let revision = u64::try_from(rev).map_err(|_| ApiError::internal())?;
    let doc: Value = serde_json::from_str(&raw).map_err(|_| ApiError::internal())?;
    if !is_valid_v2_doc(&doc) {
        return Err(ApiError::status(
            StatusCode::PRECONDITION_FAILED,
            "v2_sync_required",
        ));
    }
    Ok((revision, doc))
}

fn respond_with_etag(headers: &HeaderMap, payload: Value) -> Response {
    let tag = etag_of(&payload);
    if headers
        .get(header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.trim() == tag)
    {
        let mut resp = empty_response(StatusCode::NOT_MODIFIED);
        if let Ok(val) = HeaderValue::from_str(&tag) {
            resp.headers_mut().insert(header::ETAG, val);
        }
        return resp;
    }
    let mut resp = json_response(StatusCode::OK, payload);
    if let Ok(val) = HeaderValue::from_str(&tag) {
        resp.headers_mut().insert(header::ETAG, val);
    }
    resp
}

fn project_ledger_record(raw: &Value) -> Option<Value> {
    let obj = raw.as_object()?;
    let id = obj.get("id")?.as_str()?;
    let kind = obj.get("kind")?.as_str()?;
    if kind != "expense" && kind != "income" {
        return None;
    }
    let amount_cents = obj.get("amountCents")?.as_i64()?;
    let category = obj.get("category")?.as_str()?;
    let note = obj.get("note").and_then(Value::as_str).unwrap_or("");
    let occurred_at = obj.get("occurredAt")?.as_i64()?;
    Some(json!({
        "id": id,
        "kind": kind,
        "amountCents": amount_cents,
        "category": category,
        "note": note,
        "occurredAt": occurred_at,
    }))
}

fn project_todo(raw: &Value, date: &str, source: &str) -> Option<Value> {
    let obj = raw.as_object()?;
    let id = obj.get("id")?.as_str()?;
    if id.starts_with("system:update") {
        return None;
    }
    let title = obj.get("title")?.as_str()?;
    let completed = obj.get("completed").and_then(Value::as_bool).unwrap_or(false);
    let created_at = obj.get("createdAt").and_then(Value::as_i64).unwrap_or(0);
    let mut item = json!({
        "id": id,
        "title": title,
        "completed": completed,
        "date": date,
        "createdAt": created_at,
        "source": source,
    });
    if let Some(remind) = obj.get("remindAt").and_then(Value::as_i64) {
        if let Some(map) = item.as_object_mut() {
            map.insert("remindAt".to_string(), json!(remind));
        }
    }
    Some(item)
}

fn project_scheduled(raw: &Value) -> Option<Value> {
    let obj = raw.as_object()?;
    let id = obj.get("id")?.as_str()?;
    let title = obj.get("title")?.as_str()?;
    let date = obj.get("date")?.as_str()?;
    let created_at = obj.get("createdAt").and_then(Value::as_i64).unwrap_or(0);
    let mut item = json!({
        "id": id,
        "title": title,
        "date": date,
        "createdAt": created_at,
    });
    if let Some(remind) = obj.get("remindAt").and_then(Value::as_i64) {
        if let Some(map) = item.as_object_mut() {
            map.insert("remindAt".to_string(), json!(remind));
        }
    }
    Some(item)
}

fn project_item(raw: &Value) -> Option<Value> {
    let obj = raw.as_object()?;
    let id = obj.get("id")?.as_str()?;
    let project_id = obj.get("projectId")?.as_str()?;
    let title = obj.get("title")?.as_str()?;
    let note = obj.get("note").and_then(Value::as_str).unwrap_or("");
    let status = obj.get("status")?.as_str()?;
    if !matches!(status, "todo" | "inProgress" | "verify" | "done") {
        return None;
    }
    Some(json!({
        "id": id,
        "projectId": project_id,
        "title": title,
        "note": note,
        "status": status,
    }))
}

fn collect_today_todos(doc: &Value, today: &str) -> Vec<Value> {
    let mut out = Vec::new();
    let mut seen_ids = HashSet::new();
    if let Some(day_todos) = doc
        .pointer(&format!("/days/{today}/todos"))
        .and_then(Value::as_array)
    {
        for raw in day_todos {
            if let Some(item) = project_todo(raw, today, "day") {
                if let Some(id) = item.get("id").and_then(Value::as_str) {
                    seen_ids.insert(id.to_string());
                }
                out.push(item);
            }
        }
    }
    // Project overdue/due unmigrated scheduled todos into today without duplicating.
    let removed_today: HashSet<&str> = doc
        .pointer(&format!("/removed/days/{today}"))
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    if let Some(scheduled) = doc.get("scheduledTodos").and_then(Value::as_array) {
        for raw in scheduled {
            let Some(obj) = raw.as_object() else { continue };
            let Some(id) = obj.get("id").and_then(Value::as_str) else { continue };
            let Some(date) = obj.get("date").and_then(Value::as_str) else { continue };
            if date <= today && !seen_ids.contains(id) && !removed_today.contains(id) {
                if let Some(item) = project_todo(raw, today, "scheduledDue") {
                    seen_ids.insert(id.to_string());
                    out.push(item);
                }
            }
        }
    }
    out
}

pub async fn get_home(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    let (_revision, doc) = load_v2_doc(&state, session.user_id).await?;
    let offset = timezone_offset_minutes(&session.timezone);
    let (cy, cm, cd) = civil_date_from_ms(now_ms(), offset);
    let today = format_ymd(cy, cm, cd);
    let this_month = format_ym(cy, cm);

    // Last 7 days list (oldest to newest ending today).
    let mut last7_dates = Vec::with_capacity(7);
    for delta in -6..=0 {
        if let Some(d) = shift_date_days(&today, delta) {
            last7_dates.push(d);
        }
    }
    let mut last7_map: BTreeMap<String, i64> =
        last7_dates.iter().map(|d| (d.clone(), 0i64)).collect();

    let mut month_expense: i64 = 0;
    let mut month_income: i64 = 0;
    let mut today_expense: i64 = 0;

    if let Some(records) = doc
        .pointer("/plugins/bookkeeping/records")
        .and_then(Value::as_array)
    {
        for raw in records {
            let Some(obj) = raw.as_object() else { continue };
            let Some(kind) = obj.get("kind").and_then(Value::as_str) else { continue };
            let Some(cents) = obj.get("amountCents").and_then(Value::as_i64) else { continue };
            let Some(ms) = obj.get("occurredAt").and_then(Value::as_i64) else { continue };
            let (ry, rm, rd) = civil_date_from_ms(ms, offset);
            let ym = format_ym(ry, rm);
            let ymd = format_ymd(ry, rm, rd);
            if ym == this_month {
                if kind == "expense" {
                    month_expense += cents;
                } else if kind == "income" {
                    month_income += cents;
                }
            }
            if kind == "expense" {
                if ymd == today {
                    today_expense += cents;
                }
                if let Some(slot) = last7_map.get_mut(&ymd) {
                    *slot += cents;
                }
            }
        }
    }

    let last7: Vec<Value> = last7_dates
        .iter()
        .map(|d| {
            json!({
                "date": d,
                "expenseCents": last7_map.get(d).copied().unwrap_or(0),
            })
        })
        .collect();

    let today_todos = collect_today_todos(&doc, &today);
    let completed_count = today_todos
        .iter()
        .filter(|t| t.get("completed").and_then(Value::as_bool) == Some(true))
        .count();
    let open_preview: Vec<Value> = today_todos
        .iter()
        .filter(|t| t.get("completed").and_then(Value::as_bool) != Some(true))
        .take(3)
        .cloned()
        .collect();

    let projects_arr = doc
        .pointer("/plugins/projects")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let items_arr = doc
        .pointer("/plugins/items")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let valid_project_ids: HashSet<&str> = projects_arr
        .iter()
        .filter_map(|p| p.get("id").and_then(Value::as_str))
        .collect();
    let mut in_progress_total = 0usize;
    let mut done_total = 0usize;
    for item in items_arr {
        if item
            .get("projectId")
            .and_then(Value::as_str)
            .is_some_and(|pid| valid_project_ids.contains(pid))
        {
            match item.get("status").and_then(Value::as_str) {
                Some("inProgress") => in_progress_total += 1,
                Some("done") => done_total += 1,
                _ => {}
            }
        }
    }

    let mut project_summaries = Vec::new();
    for proj in projects_arr.iter().take(2) {
        let Some(id) = proj.get("id").and_then(Value::as_str) else { continue };
        let Some(name) = proj.get("name").and_then(Value::as_str) else { continue };
        let mut total = 0usize;
        let mut done = 0usize;
        for item in items_arr {
            if item.get("projectId").and_then(Value::as_str) == Some(id) {
                total += 1;
                if item.get("status").and_then(Value::as_str) == Some("done") {
                    done += 1;
                }
            }
        }
        project_summaries.push(json!({
            "id": id,
            "name": name,
            "doneCount": done,
            "totalCount": total,
        }));
    }

    let payload = json!({
        "today": today,
        "timezone": session.timezone,
        "ledger": {
            "month": this_month,
            "monthExpenseCents": month_expense,
            "monthIncomeCents": month_income,
            "todayExpenseCents": today_expense,
            "last7Days": last7,
        },
        "todos": {
            "completedCount": completed_count,
            "totalCount": today_todos.len(),
            "openItems": open_preview,
        },
        "projects": project_summaries,
        "projectSummary": {
            "projectCount": valid_project_ids.len(),
            "inProgressCount": in_progress_total,
            "doneCount": done_total,
        },
    });
    Ok(respond_with_etag(&headers, payload))
}

pub async fn get_ledger(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    query: Result<Query<LedgerQuery>, QueryRejection>,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    let Query(q) = query.map_err(|_| ApiError::bad_request())?;
    if q.year.is_some() == q.month.is_some() {
        return Err(ApiError::bad_request());
    }
    let (_revision, doc) = load_v2_doc(&state, session.user_id).await?;
    let offset = timezone_offset_minutes(&session.timezone);
    let records = doc
        .pointer("/plugins/bookkeeping/records")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    if let Some(year) = q.year {
        if !(1970..=9999).contains(&year) {
            return Err(ApiError::bad_request());
        }
        let mut slots = [(0i64, 0i64, 0usize, 0usize); 12];
        for raw in records {
            let Some(obj) = raw.as_object() else { continue };
            let Some(kind) = obj.get("kind").and_then(Value::as_str) else { continue };
            let Some(cents) = obj.get("amountCents").and_then(Value::as_i64) else { continue };
            let Some(ms) = obj.get("occurredAt").and_then(Value::as_i64) else { continue };
            let (ry, rm, _) = civil_date_from_ms(ms, offset);
            if ry != year {
                continue;
            }
            let idx = (rm as usize).saturating_sub(1);
            if let Some(slot) = slots.get_mut(idx) {
                if kind == "expense" {
                    slot.0 += cents;
                    slot.2 += 1;
                } else if kind == "income" {
                    slot.1 += cents;
                    slot.3 += 1;
                }
            }
        }
        let mut year_expense = 0i64;
        let mut year_income = 0i64;
        let months: Vec<Value> = slots
            .iter()
            .enumerate()
            .map(|(i, &(exp, inc, exp_cnt, inc_cnt))| {
                year_expense += exp;
                year_income += inc;
                json!({
                    "month": i + 1,
                    "expenseCents": exp,
                    "incomeCents": inc,
                    "expenseCount": exp_cnt,
                    "incomeCount": inc_cnt,
                })
            })
            .collect();
        let payload = json!({
            "mode": "year",
            "year": year,
            "expenseCents": year_expense,
            "incomeCents": year_income,
            "balanceCents": year_income - year_expense,
            "months": months,
        });
        return Ok(respond_with_etag(&headers, payload));
    }

    let month_str = q.month.as_deref().ok_or_else(ApiError::bad_request)?;
    let (ty, tm) = parse_ym(month_str).ok_or_else(ApiError::bad_request)?;
    let mut month_expense = 0i64;
    let mut month_income = 0i64;
    let mut daily: BTreeMap<String, (i64, i64)> = BTreeMap::new();
    let mut matched: Vec<(i64, String, Value)> = Vec::new();

    for raw in records {
        let Some(projected) = project_ledger_record(raw) else { continue };
        let ms = projected.get("occurredAt").and_then(Value::as_i64).unwrap_or(0);
        let (ry, rm, rd) = civil_date_from_ms(ms, offset);
        if ry != ty || rm != tm {
            continue;
        }
        let cents = projected.get("amountCents").and_then(Value::as_i64).unwrap_or(0);
        let kind = projected.get("kind").and_then(Value::as_str).unwrap_or("");
        let ymd = format_ymd(ry, rm, rd);
        let entry = daily.entry(ymd).or_insert((0, 0));
        if kind == "expense" {
            month_expense += cents;
            entry.0 += cents;
        } else {
            month_income += cents;
            entry.1 += cents;
        }
        let id = projected.get("id").and_then(Value::as_str).unwrap_or("").to_string();
        matched.push((ms, id, projected));
    }
    matched.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));

    let limit = q.limit.unwrap_or(DEFAULT_PAGE_LIMIT).clamp(1, MAX_PAGE_LIMIT);
    let cursor = q.cursor.unwrap_or(0);
    let total_count = matched.len();
    let page_items: Vec<Value> = matched
        .into_iter()
        .skip(cursor)
        .take(limit)
        .map(|(_, _, v)| v)
        .collect();
    let next_cursor = if cursor + page_items.len() < total_count {
        Some(cursor + page_items.len())
    } else {
        None
    };

    let expense_cats: Vec<String> = doc
        .pointer("/plugins/bookkeeping/categories/expense")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(Value::as_str).map(str::to_string).collect())
        .unwrap_or_default();
    let income_cats: Vec<String> = doc
        .pointer("/plugins/bookkeeping/categories/income")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(Value::as_str).map(str::to_string).collect())
        .unwrap_or_default();

    let daily_json: BTreeMap<String, Value> = daily
        .into_iter()
        .map(|(k, (exp, inc))| (k, json!({ "expenseCents": exp, "incomeCents": inc })))
        .collect();

    let payload = json!({
        "mode": "month",
        "month": month_str,
        "expenseCents": month_expense,
        "incomeCents": month_income,
        "balanceCents": month_income - month_expense,
        "totalCount": total_count,
        "daily": daily_json,
        "categories": { "expense": expense_cats, "income": income_cats },
        "records": page_items,
        "nextCursor": next_cursor,
    });
    Ok(respond_with_etag(&headers, payload))
}

fn parse_ym(raw: &str) -> Option<(i32, u32)> {
    let (ys, ms) = raw.split_once('-')?;
    if ys.len() != 4 || ms.len() != 2 {
        return None;
    }
    let y = ys.parse::<i32>().ok()?;
    let m = ms.parse::<u32>().ok()?;
    if !(1970..=9999).contains(&y) || !(1..=12).contains(&m) {
        return None;
    }
    Some((y, m))
}

pub async fn get_todos(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    query: Result<Query<TodosQuery>, QueryRejection>,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    let Query(q) = query.map_err(|_| ApiError::bad_request())?;
    let (_revision, doc) = load_v2_doc(&state, session.user_id).await?;
    let offset = timezone_offset_minutes(&session.timezone);
    let (cy, cm, cd) = civil_date_from_ms(now_ms(), offset);
    let today = format_ymd(cy, cm, cd);
    let yesterday = shift_date_days(&today, -1).unwrap_or_else(|| today.clone());

    match q.view.as_str() {
        "today" => {
            let items = collect_today_todos(&doc, &today);
            Ok(respond_with_etag(
                &headers,
                json!({ "view": "today", "date": today, "items": items }),
            ))
        }
        "scheduled" => {
            let mut items: Vec<Value> = doc
                .get("scheduledTodos")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(project_scheduled)
                        .filter(|t| t.get("date").and_then(Value::as_str).is_some_and(|d| d > today.as_str()))
                        .collect()
                })
                .unwrap_or_default();
            items.sort_by(|a, b| {
                let da = a.get("date").and_then(Value::as_str).unwrap_or("");
                let db = b.get("date").and_then(Value::as_str).unwrap_or("");
                da.cmp(db)
            });
            Ok(respond_with_etag(
                &headers,
                json!({ "view": "scheduled", "today": today, "items": items }),
            ))
        }
        "yesterday-open" => {
            let items: Vec<Value> = doc
                .pointer(&format!("/days/{yesterday}/todos"))
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|raw| project_todo(raw, &yesterday, "day"))
                        .filter(|t| t.get("completed").and_then(Value::as_bool) != Some(true))
                        .collect()
                })
                .unwrap_or_default();
            Ok(respond_with_etag(
                &headers,
                json!({ "view": "yesterday-open", "date": yesterday, "readOnly": true, "items": items }),
            ))
        }
        "history" => {
            let window_days = q.days.unwrap_or(90).clamp(1, 365) as i64;
            let earliest = shift_date_days(&today, -window_days).unwrap_or_else(|| "1970-01-01".to_string());
            let mut dates: Vec<(&str, Vec<Value>)> = Vec::new();
            if let Some(days_obj) = doc.get("days").and_then(Value::as_object) {
                for (date, day_val) in days_obj {
                    if date.as_str() >= today.as_str() || date.as_str() < earliest.as_str() {
                        continue;
                    }
                    // Strictly exclude note-only dates before counting/pagination.
                    let todos: Vec<Value> = day_val
                        .get("todos")
                        .and_then(Value::as_array)
                        .map(|arr| arr.iter().filter_map(|raw| project_todo(raw, date, "day")).collect())
                        .unwrap_or_default();
                    if !todos.is_empty() {
                        dates.push((date.as_str(), todos));
                    }
                }
            }
            dates.sort_by(|a, b| b.0.cmp(a.0));
            let limit = q.limit.unwrap_or(DEFAULT_PAGE_LIMIT).clamp(1, MAX_PAGE_LIMIT);
            let cursor = q.cursor.unwrap_or(0);
            let total_days = dates.len();
            let page: Vec<Value> = dates
                .into_iter()
                .skip(cursor)
                .take(limit)
                .map(|(date, todos)| json!({ "date": date, "todos": todos }))
                .collect();
            let next_cursor = if cursor + page.len() < total_days {
                Some(cursor + page.len())
            } else {
                None
            };
            Ok(respond_with_etag(
                &headers,
                json!({
                    "view": "history",
                    "readOnly": true,
                    "days": page,
                    "totalDays": total_days,
                    "nextCursor": next_cursor,
                }),
            ))
        }
        _ => Err(ApiError::bad_request()),
    }
}

pub async fn get_projects(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    query: Result<Query<PageQuery>, QueryRejection>,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    let Query(q) = query.map_err(|_| ApiError::bad_request())?;
    let (_revision, doc) = load_v2_doc(&state, session.user_id).await?;

    let projects_arr = doc
        .pointer("/plugins/projects")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let items_arr = doc
        .pointer("/plugins/items")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let limit = q.limit.unwrap_or(DEFAULT_PAGE_LIMIT).clamp(1, MAX_PAGE_LIMIT);
    let cursor = q.cursor.unwrap_or(0);
    let total = projects_arr.len();
    let mut page = Vec::new();
    for proj in projects_arr.iter().skip(cursor).take(limit) {
        let Some(id) = proj.get("id").and_then(Value::as_str) else { continue };
        let Some(name) = proj.get("name").and_then(Value::as_str) else { continue };
        let mut total_items = 0usize;
        let mut done_items = 0usize;
        for item in items_arr {
            if item.get("projectId").and_then(Value::as_str) == Some(id) {
                total_items += 1;
                if item.get("status").and_then(Value::as_str) == Some("done") {
                    done_items += 1;
                }
            }
        }
        page.push(json!({
            "id": id,
            "name": name,
            "doneCount": done_items,
            "totalCount": total_items,
        }));
    }
    let next_cursor = if cursor + page.len() < total {
        Some(cursor + page.len())
    } else {
        None
    };

    Ok(respond_with_etag(
        &headers,
        json!({
            "projects": page,
            "totalCount": total,
            "nextCursor": next_cursor,
        }),
    ))
}

pub async fn get_project_detail(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(project_id): Path<String>,
    query: Result<Query<PageQuery>, QueryRejection>,
) -> Result<Response, ApiError> {
    let session = authenticate_mobile(&state, &headers).await?;
    let Query(q) = query.map_err(|_| ApiError::bad_request())?;
    let (_revision, doc) = load_v2_doc(&state, session.user_id).await?;

    let project = doc
        .pointer("/plugins/projects")
        .and_then(Value::as_array)
        .and_then(|arr| {
            arr.iter()
                .find(|p| p.get("id").and_then(Value::as_str) == Some(project_id.as_str()))
        })
        .ok_or_else(|| ApiError::status(StatusCode::NOT_FOUND, "not_found"))?;

    let name = project.get("name").and_then(Value::as_str).unwrap_or("");
    let description = project.get("description").and_then(Value::as_str).unwrap_or("");

    let all_items: Vec<Value> = doc
        .pointer("/plugins/items")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter(|item| {
                    item.get("projectId").and_then(Value::as_str) == Some(project_id.as_str())
                })
                .filter_map(project_item)
                .collect()
        })
        .unwrap_or_default();

    let total_items = all_items.len();
    let done_items = all_items
        .iter()
        .filter(|i| i.get("status").and_then(Value::as_str) == Some("done"))
        .count();
    let limit = q.limit.unwrap_or(DEFAULT_PAGE_LIMIT).clamp(1, MAX_PAGE_LIMIT);
    let cursor = q.cursor.unwrap_or(0);
    let page: Vec<Value> = all_items.into_iter().skip(cursor).take(limit).collect();
    let next_cursor = if cursor + page.len() < total_items {
        Some(cursor + page.len())
    } else {
        None
    };

    Ok(respond_with_etag(
        &headers,
        json!({
            "project": {
                "id": project_id,
                "name": name,
                "description": description,
                "doneCount": done_items,
                "totalCount": total_items,
            },
            "items": page,
            "nextCursor": next_cursor,
        }),
    ))
}
