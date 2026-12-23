//! SQLite persistence, idempotency, retention pruning, and replay queries for Dianguanjia.

use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde_json::json;

use crate::auth::now_ms;
use crate::error::ApiError;

use super::types::{
    ChannelSnapshot, DianguanjiaEvent, EventLevel, PanelSnapshot, ValidatedEvent, ValidatedPanel,
    ValidatedResolve, MAX_RETAINED_EVENTS, RETENTION_WINDOW_MS,
};

pub enum PushEventOutcome {
    Accepted {
        seq: u64,
        event: DianguanjiaEvent,
        payload_json: String,
    },
    Duplicate {
        seq: u64,
    },
}

pub struct ResolveOutcome {
    pub resolved: usize,
    pub seq: u64,
    pub payload_json: Option<String>,
}

pub struct PutPanelOutcome {
    pub seq: u64,
    pub payload_json: String,
}

pub struct ReplayEntry {
    pub seq: u64,
    pub kind: String,
    pub payload_json: String,
}

pub enum StreamReplay {
    Reset {
        cursor: u64,
    },
    CatchUp {
        cursor: u64,
        entries: Vec<ReplayEntry>,
    },
}

fn next_channel_seq(tx: &Transaction<'_>, channel: &str, now: i64) -> Result<u64, ApiError> {
    let current: Option<i64> = tx
        .query_row(
            "SELECT cursor FROM dgj_channels WHERE channel = ?1",
            params![channel],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| ApiError::internal())?;
    let next = current.unwrap_or(0).saturating_add(1);
    tx.execute(
        "INSERT INTO dgj_channels (channel, cursor, min_retained_seq, updated_at) \
         VALUES (?1, ?2, 0, ?3) \
         ON CONFLICT(channel) DO UPDATE SET cursor = excluded.cursor, updated_at = excluded.updated_at",
        params![channel, next, now],
    )
    .map_err(|_| ApiError::internal())?;
    u64::try_from(next).map_err(|_| ApiError::internal())
}

fn prune_channel(tx: &Transaction<'_>, channel: &str, now: i64) -> Result<(), ApiError> {
    let cutoff = now.saturating_sub(RETENTION_WINDOW_MS);
    let max_events_i64 = i64::try_from(MAX_RETAINED_EVENTS).map_err(|_| ApiError::internal())?;

    // Prune events older than 7 days or beyond the latest 200 items.
    let pruned_event_seq: Option<i64> = tx
        .query_row(
            "SELECT MAX(seq) FROM dgj_events WHERE channel = ?1 AND ( \
                received_at < ?2 OR seq NOT IN ( \
                    SELECT seq FROM dgj_events WHERE channel = ?1 ORDER BY seq DESC LIMIT ?3 \
                ) \
            )",
            params![channel, cutoff, max_events_i64],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| ApiError::internal())?
        .flatten();
    if pruned_event_seq.is_some() {
        tx.execute(
            "DELETE FROM dgj_events WHERE channel = ?1 AND ( \
                received_at < ?2 OR seq NOT IN ( \
                    SELECT seq FROM dgj_events WHERE channel = ?1 ORDER BY seq DESC LIMIT ?3 \
                ) \
            )",
            params![channel, cutoff, max_events_i64],
        )
        .map_err(|_| ApiError::internal())?;
    }

    let pruned_log_seq: Option<i64> = tx
        .query_row(
            "SELECT MAX(seq) FROM dgj_stream_log WHERE channel = ?1 AND ( \
                created_at < ?2 OR seq NOT IN ( \
                    SELECT seq FROM dgj_stream_log WHERE channel = ?1 ORDER BY seq DESC LIMIT ?3 \
                ) \
            )",
            params![channel, cutoff, max_events_i64],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| ApiError::internal())?
        .flatten();
    if let Some(max_pruned) = pruned_log_seq {
        tx.execute(
            "DELETE FROM dgj_stream_log WHERE channel = ?1 AND seq <= ?2",
            params![channel, max_pruned],
        )
        .map_err(|_| ApiError::internal())?;
    }

    let highest_pruned = match (pruned_event_seq, pruned_log_seq) {
        (Some(a), Some(b)) => Some(a.max(b)),
        (Some(a), None) | (None, Some(a)) => Some(a),
        (None, None) => None,
    };
    if let Some(pruned_seq) = highest_pruned {
        tx.execute(
            "UPDATE dgj_channels \
             SET min_retained_seq = MAX(min_retained_seq, ?2) \
             WHERE channel = ?1",
            params![channel, pruned_seq],
        )
        .map_err(|_| ApiError::internal())?;
    }
    Ok(())
}

pub fn push_event(conn: &mut Connection, req: ValidatedEvent) -> Result<PushEventOutcome, ApiError> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|_| ApiError::internal())?;
    let existing: Option<i64> = tx
        .query_row(
            "SELECT seq FROM dgj_events WHERE channel = ?1 AND event_id = ?2",
            params![req.channel, req.event_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| ApiError::internal())?;
    if let Some(seq) = existing {
        let seq = u64::try_from(seq).map_err(|_| ApiError::internal())?;
        return Ok(PushEventOutcome::Duplicate { seq });
    }

    let now = now_ms();
    let seq = next_channel_seq(&tx, &req.channel, now)?;
    let seq_i64 = i64::try_from(seq).map_err(|_| ApiError::internal())?;
    tx.execute(
        "INSERT INTO dgj_events \
         (channel, event_id, seq, group_key, level, category, title, body, url, occurred_at, received_at, resolved_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NULL)",
        params![
            req.channel,
            req.event_id,
            seq_i64,
            req.group_key,
            req.level.as_str(),
            req.category,
            req.title,
            req.body,
            req.url,
            req.occurred_at,
            now
        ],
    )
    .map_err(|_| ApiError::internal())?;

    let event = DianguanjiaEvent {
        event_id: req.event_id,
        seq,
        group_key: req.group_key,
        level: req.level,
        category: req.category,
        title: req.title,
        body: req.body,
        url: req.url,
        occurred_at: req.occurred_at,
        received_at: now,
    };
    let payload_json = serde_json::to_string(&json!({ "seq": seq, "event": &event }))
        .map_err(|_| ApiError::internal())?;
    tx.execute(
        "INSERT INTO dgj_stream_log (channel, seq, kind, payload_json, created_at) \
         VALUES (?1, ?2, 'event', ?3, ?4)",
        params![req.channel, seq_i64, payload_json, now],
    )
    .map_err(|_| ApiError::internal())?;

    prune_channel(&tx, &req.channel, now)?;
    tx.commit().map_err(|_| ApiError::internal())?;
    Ok(PushEventOutcome::Accepted {
        seq,
        event,
        payload_json,
    })
}

pub fn resolve_events(
    conn: &mut Connection,
    req: ValidatedResolve,
) -> Result<ResolveOutcome, ApiError> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|_| ApiError::internal())?;
    let event_ids: Vec<String> = match (&req.event_id, &req.group_key) {
        (Some(event_id), Some(group_key)) => {
            let mut stmt = tx
                .prepare(
                    "SELECT event_id FROM dgj_events \
                     WHERE channel = ?1 AND event_id = ?2 AND group_key = ?3 AND resolved_at IS NULL",
                )
                .map_err(|_| ApiError::internal())?;
            let rows = stmt
                .query_map(params![req.channel, event_id, group_key], |row| row.get(0))
                .map_err(|_| ApiError::internal())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|_| ApiError::internal())?
        }
        (Some(event_id), None) => {
            let mut stmt = tx
                .prepare(
                    "SELECT event_id FROM dgj_events \
                     WHERE channel = ?1 AND event_id = ?2 AND resolved_at IS NULL",
                )
                .map_err(|_| ApiError::internal())?;
            let rows = stmt
                .query_map(params![req.channel, event_id], |row| row.get(0))
                .map_err(|_| ApiError::internal())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|_| ApiError::internal())?
        }
        (None, Some(group_key)) => {
            let mut stmt = tx
                .prepare(
                    "SELECT event_id FROM dgj_events \
                     WHERE channel = ?1 AND group_key = ?2 AND resolved_at IS NULL",
                )
                .map_err(|_| ApiError::internal())?;
            let rows = stmt
                .query_map(params![req.channel, group_key], |row| row.get(0))
                .map_err(|_| ApiError::internal())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|_| ApiError::internal())?
        }
        (None, None) => return Err(ApiError::bad_request()),
    };

    if event_ids.is_empty() {
        let current: i64 = tx
            .query_row(
                "SELECT cursor FROM dgj_channels WHERE channel = ?1",
                params![req.channel],
                |row| row.get(0),
            )
            .optional()
            .map_err(|_| ApiError::internal())?
            .unwrap_or(0);
        let seq = u64::try_from(current).map_err(|_| ApiError::internal())?;
        return Ok(ResolveOutcome {
            resolved: 0,
            seq,
            payload_json: None,
        });
    }

    let now = now_ms();
    for id in &event_ids {
        tx.execute(
            "UPDATE dgj_events SET resolved_at = ?3 \
             WHERE channel = ?1 AND event_id = ?2 AND resolved_at IS NULL",
            params![req.channel, id, now],
        )
        .map_err(|_| ApiError::internal())?;
    }

    let seq = next_channel_seq(&tx, &req.channel, now)?;
    let seq_i64 = i64::try_from(seq).map_err(|_| ApiError::internal())?;
    let payload_json = serde_json::to_string(&json!({
        "seq": seq,
        "eventIds": event_ids,
        "groupKey": req.group_key,
    }))
    .map_err(|_| ApiError::internal())?;
    tx.execute(
        "INSERT INTO dgj_stream_log (channel, seq, kind, payload_json, created_at) \
         VALUES (?1, ?2, 'resolve', ?3, ?4)",
        params![req.channel, seq_i64, payload_json, now],
    )
    .map_err(|_| ApiError::internal())?;

    prune_channel(&tx, &req.channel, now)?;
    tx.commit().map_err(|_| ApiError::internal())?;
    Ok(ResolveOutcome {
        resolved: event_ids.len(),
        seq,
        payload_json: Some(payload_json),
    })
}

pub fn put_panel(conn: &mut Connection, req: ValidatedPanel) -> Result<PutPanelOutcome, ApiError> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|_| ApiError::internal())?;
    let now = now_ms();
    let seq = next_channel_seq(&tx, &req.channel, now)?;
    let seq_i64 = i64::try_from(seq).map_err(|_| ApiError::internal())?;
    let panel_json = serde_json::to_string(&req.panel).map_err(|_| ApiError::internal())?;

    tx.execute(
        "INSERT INTO dgj_panels (channel, revision, payload_json, updated_at, received_at) \
         VALUES (?1, ?2, ?3, ?4, ?5) \
         ON CONFLICT(channel) DO UPDATE SET \
         revision = excluded.revision, payload_json = excluded.payload_json, \
         updated_at = excluded.updated_at, received_at = excluded.received_at",
        params![req.channel, seq_i64, panel_json, req.panel.updated_at, now],
    )
    .map_err(|_| ApiError::internal())?;

    let payload_json = serde_json::to_string(&json!({
        "seq": seq,
        "panel": &req.panel,
    }))
    .map_err(|_| ApiError::internal())?;
    tx.execute(
        "INSERT INTO dgj_stream_log (channel, seq, kind, payload_json, created_at) \
         VALUES (?1, ?2, 'panel', ?3, ?4)",
        params![req.channel, seq_i64, payload_json, now],
    )
    .map_err(|_| ApiError::internal())?;

    prune_channel(&tx, &req.channel, now)?;
    tx.commit().map_err(|_| ApiError::internal())?;
    Ok(PutPanelOutcome { seq, payload_json })
}

pub fn get_snapshot(conn: &mut Connection, channel: &str) -> Result<ChannelSnapshot, ApiError> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|_| ApiError::internal())?;
    let now = now_ms();
    let has_channel: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM dgj_channels WHERE channel = ?1)",
            params![channel],
            |row| row.get::<_, i64>(0),
        )
        .map_err(|_| ApiError::internal())?
        != 0;
    if has_channel {
        prune_channel(&tx, channel, now)?;
    }

    let cursor_i64: i64 = tx
        .query_row(
            "SELECT cursor FROM dgj_channels WHERE channel = ?1",
            params![channel],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| ApiError::internal())?
        .unwrap_or(0);
    let cursor = u64::try_from(cursor_i64).map_err(|_| ApiError::internal())?;

    let panel_json: Option<String> = tx
        .query_row(
            "SELECT payload_json FROM dgj_panels WHERE channel = ?1",
            params![channel],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| ApiError::internal())?;
    let panel: Option<PanelSnapshot> = match panel_json {
        Some(raw) => Some(serde_json::from_str(&raw).map_err(|_| ApiError::internal())?),
        None => None,
    };

    let events = {
        let mut stmt = tx
            .prepare(
                "SELECT event_id, seq, group_key, level, category, title, body, url, occurred_at, received_at \
                 FROM dgj_events \
                 WHERE channel = ?1 AND resolved_at IS NULL \
                 ORDER BY seq DESC",
            )
            .map_err(|_| ApiError::internal())?;
        let rows = stmt
            .query_map(params![channel], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, Option<String>>(7)?,
                    row.get::<_, i64>(8)?,
                    row.get::<_, i64>(9)?,
                ))
            })
            .map_err(|_| ApiError::internal())?;
        let mut list = Vec::new();
        for item in rows {
            let (
                event_id,
                seq,
                group_key,
                level_str,
                category,
                title,
                body,
                url,
                occurred_at,
                received_at,
            ) = item.map_err(|_| ApiError::internal())?;
            let seq = u64::try_from(seq).map_err(|_| ApiError::internal())?;
            let level = EventLevel::parse(&level_str).unwrap_or(EventLevel::Info);
            list.push(DianguanjiaEvent {
                event_id,
                seq,
                group_key,
                level,
                category,
                title,
                body,
                url,
                occurred_at,
                received_at,
            });
        }
        list
    };

    tx.commit().map_err(|_| ApiError::internal())?;
    Ok(ChannelSnapshot {
        channel: channel.to_string(),
        cursor,
        panel,
        events,
    })
}

pub fn get_stream_replay(
    conn: &mut Connection,
    channel: &str,
    since: Option<u64>,
) -> Result<StreamReplay, ApiError> {
    let row: Option<(i64, i64)> = conn
        .query_row(
            "SELECT cursor, min_retained_seq FROM dgj_channels WHERE channel = ?1",
            params![channel],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|_| ApiError::internal())?;
    let (cursor, min_retained) = match row {
        Some((c, m)) => (
            u64::try_from(c).map_err(|_| ApiError::internal())?,
            u64::try_from(m).map_err(|_| ApiError::internal())?,
        ),
        None => (0, 0),
    };

    let Some(since) = since else {
        return Ok(StreamReplay::CatchUp {
            cursor,
            entries: Vec::new(),
        });
    };

    if since > cursor || (cursor > 0 && since < min_retained) {
        return Ok(StreamReplay::Reset { cursor });
    }
    if since == cursor {
        return Ok(StreamReplay::CatchUp {
            cursor,
            entries: Vec::new(),
        });
    }

    let since_i64 = i64::try_from(since).map_err(|_| ApiError::internal())?;
    let mut stmt = conn
        .prepare(
            "SELECT seq, kind, payload_json FROM dgj_stream_log \
             WHERE channel = ?1 AND seq > ?2 \
             ORDER BY seq ASC",
        )
        .map_err(|_| ApiError::internal())?;
    let rows = stmt
        .query_map(params![channel, since_i64], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })
        .map_err(|_| ApiError::internal())?;
    let mut entries = Vec::new();
    for item in rows {
        let (seq, kind, payload_json) = item.map_err(|_| ApiError::internal())?;
        entries.push(ReplayEntry {
            seq: u64::try_from(seq).map_err(|_| ApiError::internal())?,
            kind,
            payload_json,
        });
    }
    Ok(StreamReplay::CatchUp { cursor, entries })
}
