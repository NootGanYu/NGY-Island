//! Only an explicit, unique source relationship may forward an offline completion.
use crate::error::ApiError;
use axum::http::StatusCode;
use rusqlite::{params, OptionalExtension, Transaction};
use serde_json::Value;
use std::collections::HashMap;

pub(super) fn rebuild(
    tx: &Transaction<'_>,
    user: i64,
    doc: &Value,
    now: i64,
) -> Result<(), ApiError> {
    let Some(days) = doc["days"].as_object() else {
        return Ok(());
    };
    let mut links = HashMap::new();
    let rows = days.iter().flat_map(|(date, day)| {
        day["todos"]
            .as_array()
            .into_iter()
            .flatten()
            .map(move |todo| (date, todo))
    });
    let mut counts = HashMap::new();
    for (date, todo) in rows.clone() {
        if let Some(id) = todo["id"].as_str() {
            *counts.entry((date.as_str(), id)).or_insert(0) += 1
        }
    }
    for (target_date, todo) in rows {
        let source = &todo["carriedFrom"];
        let (Some(id), Some(from), Some(target)) = (
            source["id"].as_str(),
            source["date"].as_str(),
            todo["id"].as_str(),
        ) else {
            continue;
        };
        if from >= target_date.as_str()
            || counts.get(&(from, id)) != Some(&1)
            || counts.get(&(target_date.as_str(), target)) != Some(&1)
        {
            continue;
        }
        links
            .entry((from, id))
            .and_modify(|e| *e = None)
            .or_insert(Some((target_date, target)));
    }
    tx.execute(
        "DELETE FROM todo_carryover_links WHERE user_id=?1",
        params![user],
    )
    .map_err(|_| ApiError::internal())?;
    for ((date, id), link) in links {
        if let Some((target_date, target)) = link {
            tx.execute("INSERT INTO todo_carryover_links (user_id,source_todo_id,source_date,target_todo_id,target_date,created_at) VALUES (?1,?2,?3,?4,?5,?6)",
            params![user,id,date,target,target_date,now]).map_err(|_|ApiError::internal())?;
        }
    }
    Ok(())
}

pub(super) fn resolve(
    tx: &Transaction<'_>,
    user: i64,
    source: &str,
    from: &str,
    today: &str,
) -> Result<String, ApiError> {
    let mut key = (source.to_owned(), from.to_owned());
    while key.1.as_str() < today {
        key=tx.query_row("SELECT target_todo_id,target_date FROM todo_carryover_links WHERE user_id=?1 AND source_todo_id=?2 AND source_date=?3 AND target_date>?3 AND target_date<=?4",
            params![user,key.0,key.1,today],|row|Ok((row.get(0)?,row.get(1)?))).optional().map_err(|_|ApiError::internal())?
            .ok_or_else(||ApiError::status(StatusCode::CONFLICT,"carryover_unresolved"))?;
    }
    Ok(key.0)
}
